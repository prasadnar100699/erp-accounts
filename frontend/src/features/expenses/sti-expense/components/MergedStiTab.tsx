import { useMemo, useState } from 'react';
import { Button, Input, Progress, Space, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, FileTextOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { DateRangeFilter } from '@/features/payables/purchase-expense/components/DateRangeFilter';
import { FilterSelect } from '@/features/payables/purchase-expense/components/FilterSelect';
import { useDebouncedValue } from '@/features/payables/purchase-expense/hooks/useDebouncedValue';
import { todayForApi } from '@/features/payables/purchase-expense/utils/filters.utils';
import { formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import '@/features/payables/purchase-expense/styles/purchase-expense.css';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useMergedStiGroups, type MergedStiGroup } from '../api/expenseApi';
import MergedStiDetailsDrawer from './MergedStiDetailsDrawer';
import CashierStiVoucherModal from './CashierStiVoucherModal';
import { getAccountingState, STATE_META } from '../utils/accountingState';

const { Text } = Typography;

const createDefaultFilters = () => {
  const today = todayForApi();
  return { search: '', dateFrom: today, dateTo: today, status: 'ALL' };
};

export default function MergedStiTab() {
  const [filters, setFilters] = useState(createDefaultFilters);
  const [viewId, setViewId] = useState<number | null>(null);
  const [voucherGroup, setVoucherGroup] = useState<MergedStiGroup | null>(null);
  const search = useDebouncedValue(filters.search);

  const query = useMergedStiGroups({
    search: search.trim(),
    fromDate: filters.dateFrom || undefined,
    toDate: filters.dateTo || undefined,
  });

  const items = useMemo(
    () =>
      (query.data ?? []).filter(
        (r) =>
          r.sourceType === 'CASHIER' &&
          (filters.status === 'ALL' || getAccountingState(r) === filters.status),
      ),
    [query.data, filters.status],
  );

  const totals = useMemo(
    () =>
      items.reduce(
        (t, r) => ({
          total: t.total + r.totalAmount,
          posted: t.posted + r.postedAmount,
          remaining: t.remaining + r.remainingAmount,
        }),
        { total: 0, posted: 0, remaining: 0 },
      ),
    [items],
  );

  const money = (v: number) => (
    <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
      {formatCurrency(v)}
    </span>
  );

  const columns: ColumnsType<MergedStiGroup> = [
    {
      title: 'Expense No.',
      key: 'groupNo',
      width: 180,
      fixed: 'left',
      sorter: (a, b) => a.groupNo.localeCompare(b.groupNo),
      render: (_, r) => (
        <div>
          <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
            {r.groupNo}
          </Text>
          <div className="text-[11px] text-slate-500">
            {r.count} invoice{r.count === 1 ? '' : 's'}
          </div>
        </div>
      ),
    },
    {
      title: 'Client',
      dataIndex: 'clientName',
      ellipsis: true,
      render: (v: string) => <span style={{ fontSize: 12 }}>{v || '—'}</span>,
    },
    {
      title: 'Paid Date',
      dataIndex: 'paymentDate',
      width: 110,
      sorter: (a, b) => new Date(a.paymentDate ?? 0).getTime() - new Date(b.paymentDate ?? 0).getTime(),
      render: (v: string) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">{v ? formatDate(v) : '—'}</span>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 200,
      render: (_, r) => {
        const meta = STATE_META[getAccountingState(r)];
        const percent = r.totalAmount > 0 ? Math.round((r.postedAmount / r.totalAmount) * 100) : 0;
        return (
          <div>
            <Tag color={meta.color} style={{ margin: 0, fontSize: 11 }}>{meta.label}</Tag>
            <Progress percent={percent} size="small" style={{ margin: 0, maxWidth: 170 }} />
          </div>
        );
      },
    },
    {
      title: 'Expense Total',
      dataIndex: 'totalAmount',
      align: 'right',
      width: 140,
      sorter: (a, b) => a.totalAmount - b.totalAmount,
      render: money,
    },
    { title: 'Posted', dataIndex: 'postedAmount', align: 'right', width: 130, render: money },
    { title: 'Remaining', dataIndex: 'remainingAmount', align: 'right', width: 130, render: money },
    {
      title: 'Voucher No.',
      dataIndex: 'paymentVoucherNumber',
      width: 140,
      render: (v: string) => <span style={{ fontSize: 12 }}>{v || '—'}</span>,
    },
    {
      title: 'Cashier',
      dataIndex: 'paidByName',
      width: 120,
      ellipsis: true,
      render: (v: string) => <span style={{ fontSize: 12 }}>{v || '—'}</span>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 90,
      align: 'center',
      fixed: 'right',
      render: (_, r) => {
        const done = getAccountingState(r) === 'POSTED';
        const label = done ? 'Fully posted' : r.postedAmount > 0 ? 'Continue Voucher' : 'Create Voucher';
        return (
          <Space size={2}>
            <Tooltip title="View Details">
              <Button type="text" shape="circle" size="small" aria-label="View Details"
                icon={<EyeOutlined />} style={{ color: '#64748B' }} onClick={() => setViewId(r.id)} />
            </Tooltip>
            <Tooltip title={label}>
              <Button type="text" shape="circle" size="small" aria-label={label}
                icon={<FileTextOutlined />} disabled={done}
                style={{ color: done ? '#bfbfbf' : '#722ED1' }} onClick={() => setVoucherGroup(r)} />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', background: '#fff' }}>
      <div className="flex flex-wrap items-center gap-2 px-5 py-2 border-b border-slate-200 bg-slate-50/70">
        <Input
          size="small"
          placeholder="Expense no, client, STI invoice…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          allowClear
          style={{ width: 260 }}
        />
        <DateRangeFilter
          from={filters.dateFrom}
          to={filters.dateTo}
          onChange={(dateFrom, dateTo) => setFilters({ ...filters, dateFrom, dateTo })}
        />
        <FilterSelect
          value={filters.status}
          allLabel="All Status"
          onChange={(status) => setFilters({ ...filters, status })}
          options={Object.entries(STATE_META).map(([value, m]) => ({ value, label: m.label }))}
        />
        <Button size="small" onClick={() => setFilters(createDefaultFilters())}>
          Reset
        </Button>
        <Button size="small" icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>
          Refresh
        </Button>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          Showing {items.length}
        </Text>
      </div>

      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex flex-wrap items-center gap-8 text-sm">
        <span><Text type="secondary">Total Expense: </Text><Text strong>{formatCurrency(totals.total)}</Text></span>
        <span><Text type="secondary">Posted: </Text><Text strong>{formatCurrency(totals.posted)}</Text></span>
        <span><Text type="secondary">Remaining: </Text><Text strong>{formatCurrency(totals.remaining)}</Text></span>
      </div>

      <div className="px-5 py-1.5 flex gap-5 text-xs text-slate-500">
        <span><EyeOutlined style={{ color: '#64748B' }} /> View details</span>
        <span><FileTextOutlined style={{ color: '#722ED1' }} /> Create voucher</span>
      </div>

      <div style={{ padding: '0 12px' }}>
        <Table<MergedStiGroup>
          rowKey="id"
          size="small"
          tableLayout="fixed"
          loading={query.isLoading}
          columns={columns}
          dataSource={items}
          scroll={{ x: 1420, y: 'calc(100vh - 320px)' }}
          locale={{
            emptyText: query.isError
              ? 'Could not load STI expenses. Press Refresh to try again.'
              : 'No STI expenses for the selected dates and filters',
          }}
          pagination={{
            pageSize: 50,
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
            showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
            size: 'small',
            style: { margin: '4px 12px' },
          }}
          rowClassName={() => 'hover:bg-slate-50 transition'}
          className="purchase-expense-table"
        />
      </div>

      <MergedStiDetailsDrawer open={viewId !== null} groupId={viewId} onClose={() => setViewId(null)} />
      <CashierStiVoucherModal
        open={!!voucherGroup}
        group={voucherGroup}
        onClose={() => setVoucherGroup(null)}
        onSuccess={() => { setVoucherGroup(null); query.refetch(); }}
      />
    </div>
  );
}