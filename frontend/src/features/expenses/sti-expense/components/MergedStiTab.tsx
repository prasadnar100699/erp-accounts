import { useMemo, useState } from 'react';
import {
  Button, Card, Input, Popover, Progress, Segmented, Select, Space, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined, EyeOutlined, FileTextOutlined, InfoCircleOutlined, ReloadOutlined, SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { DateRangeFilter } from '../../../../components/common/DateRangeFilter';
import { useDebouncedValue } from '@/features/payables/purchase-expense/hooks/useDebouncedValue';
import { formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import '@/features/payables/purchase-expense/styles/purchase-expense.css';
import { todayYmd } from '@/lib/dateFormat';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useFillHeight } from '../../employee-expense/hooks/useFillHeight';
import { useMergedStiGroups, type MergedStiGroup } from '../api/expenseApi';
import MergedStiDetailsDrawer from './MergedStiDetailsDrawer';
import CashierStiVoucherModal from './CashierStiVoucherModal';
import { getAccountingState, STATE_META, type AccountingState } from '../utils/accountingState';

const { Text } = Typography;

type StatusFilter = 'ALL' | AccountingState;

interface Filters {
  search: string;
  from: string | null;
  to: string | null;
  client: string | null;
  contact: string | null;
  cashier: string | null;
  status: StatusFilter;
}

const createDefaultFilters = (): Filters => {
  const today = todayYmd();
  return { search: '', from: today, to: today, client: null, contact: null, cashier: null, status: 'ALL' };
};

const STATES: AccountingState[] = ['PENDING', 'PARTIAL', 'POSTED'];
const ROW_COLOR: Record<AccountingState, string> = {
  PENDING: '#fef9c3',
  PARTIAL: '#dbeafe',
  POSTED: '#dcfce7',
};

// Styles the cells, so fixed columns and hovered rows keep the row colour.
const ROW_CSS = STATES.map(
  (s) => `.sti-row-${s} > td { background: ${ROW_COLOR[s]} !important; }`,
).join('\n');

const filterOptions = (values: Array<string | null | undefined>) =>
  [...new Set(values.map((v) => String(v ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: value }));

const swatch = (color: string) => (
  <span
    style={{
      display: 'inline-block', width: 12, height: 12, flexShrink: 0,
      borderRadius: 3, border: '1px solid #94a3b8', background: color,
    }}
  />
);

const legendRow = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 } as const;

function Legend() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Text strong style={{ fontSize: 12 }}>Actions</Text>
      <span style={legendRow}><EyeOutlined style={{ color: '#64748B' }} /> View details</span>
      <span style={legendRow}>
        <FileTextOutlined style={{ color: '#722ED1' }} /> Create or continue payment voucher
      </span>
      <Text strong style={{ fontSize: 12, marginTop: 6 }}>Row colours</Text>
      <span style={legendRow}>{swatch(ROW_COLOR.PENDING)} Cash paid, payment voucher pending</span>
      <span style={legendRow}>{swatch(ROW_COLOR.PARTIAL)} Part of the amount posted</span>
      <span style={legendRow}>{swatch(ROW_COLOR.POSTED)} Full amount posted</span>
    </div>
  );
}

export default function MergedStiTab() {
  const [filters, setFilters] = useState<Filters>(createDefaultFilters);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const [viewId, setViewId] = useState<number | null>(null);
  const [voucherGroup, setVoucherGroup] = useState<MergedStiGroup | null>(null);
  const search = useDebouncedValue(filters.search);
  const { ref: tableWrapRef, y: tableY } = useFillHeight();

  const query = useMergedStiGroups({
    search: search.trim(),
    fromDate: filters.from || undefined,
    toDate: filters.to || undefined,
  });

  const data = useMemo(
    () => ((query.data ?? []) as MergedStiGroup[]).filter((r) => r.sourceType === 'CASHIER'),
    [query.data],
  );

  const clientOptions = useMemo(() => filterOptions(data.map((r) => r.clientName)), [data]);
  const contactOptions = useMemo(() => filterOptions(data.map((r) => r.receiverName)), [data]);
  const cashierOptions = useMemo(() => filterOptions(data.map((r) => r.paidByName)), [data]);

  /** Every filter except status, so each status button can show its own count. */
  const baseRows = useMemo(
    () =>
      data.filter(
        (r) =>
          (!filters.client || r.clientName?.trim() === filters.client) &&
          (!filters.contact || r.receiverName?.trim() === filters.contact) &&
          (!filters.cashier || r.paidByName?.trim() === filters.cashier),
      ),
    [data, filters.client, filters.contact, filters.cashier],
  );

  const counts = useMemo(() => {
    const c: Record<AccountingState, number> = { PENDING: 0, PARTIAL: 0, POSTED: 0 };
    baseRows.forEach((r) => {
      c[getAccountingState(r)] += 1;
    });
    return c;
  }, [baseRows]);

  const rows = useMemo(
    () =>
      filters.status === 'ALL'
        ? baseRows
        : baseRows.filter((r) => getAccountingState(r) === filters.status),
    [baseRows, filters.status],
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (t, r) => ({
          total: t.total + r.totalAmount,
          posted: t.posted + r.postedAmount,
          remaining: t.remaining + r.remainingAmount,
        }),
        { total: 0, posted: 0, remaining: 0 },
      ),
    [rows],
  );

  const defaults = createDefaultFilters();
  const dirty = (Object.keys(defaults) as (keyof Filters)[]).some((k) => filters[k] !== defaults[k]);

  const money = (v: number) => (
    <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>{formatCurrency(v)}</span>
  );
  const cell = (v?: string | null) =>
    v ? (
      <Tooltip title={v}><span style={{ fontSize: 12 }}>{v}</span></Tooltip>
    ) : (
      <span className="text-slate-400">—</span>
    );

  const columns: ColumnsType<MergedStiGroup> = [
    {
      title: 'Entry No.',
      key: 'groupNo',
      width: 170,
      fixed: 'left',
      sorter: (a, b) => a.groupNo.localeCompare(b.groupNo),
      render: (_, r) => (
        <div>
          <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>{r.groupNo}</Text>
          <div className="text-slate-500" style={{ fontSize: 11 }}>
            {r.count} invoice{r.count === 1 ? '' : 's'}
          </div>
        </div>
      ),
    },
    {
      title: 'Paid Date',
      dataIndex: 'paymentDate',
      width: 115,
      sorter: (a, b) => new Date(a.paymentDate ?? 0).getTime() - new Date(b.paymentDate ?? 0).getTime(),
      render: (v: string) => <span style={{ fontSize: 12 }}>{v ? formatDate(v) : '—'}</span>,
    },
    {
      title: 'Client',
      dataIndex: 'clientName',
      width: 190,
      ellipsis: true,
      sorter: (a, b) => (a.clientName || '').localeCompare(b.clientName || ''),
      render: cell,
    },
    { title: 'Contact Person', dataIndex: 'receiverName', width: 150, ellipsis: true, render: cell },
    { title: 'STI Invoices', dataIndex: 'expenseNos', width: 200, ellipsis: true, render: cell },
    {
      title: 'Status',
      key: 'status',
      width: 170,
      render: (_, r) => {
        const meta = STATE_META[getAccountingState(r)];
        const percent = r.totalAmount > 0 ? Math.round((r.postedAmount / r.totalAmount) * 100) : 0;
        return (
          <div>
            <Tag color={meta.color} style={{ margin: 0, fontSize: 11 }}>{meta.label}</Tag>
            <Progress percent={percent} size="small" style={{ margin: 0, maxWidth: 145 }} />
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
    { title: 'Voucher No.', dataIndex: 'paymentVoucherNumber', width: 140, render: cell },
    { title: 'Cashier', dataIndex: 'paidByName', width: 130, ellipsis: true, render: cell },
    {
      title: 'Actions',
      key: 'actions',
      width: 100,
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
    <>
      <style>{ROW_CSS}</style>

      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey="entries"
          items={[{ key: 'entries', label: `Other Expense Entries (${data.length})` }]}
        />
      </Card>

      {/* Filters */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 flex items-center flex-wrap gap-x-2 gap-y-1.5">
        <Input
          size="small"
          placeholder="Entry no, client, STI invoice…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={filters.search}
          onChange={(e) => set({ search: e.target.value })}
          allowClear
          style={{ width: 230 }}
        />
        <Select
          size="small" showSearch allowClear optionFilterProp="label" placeholder="Client"
          style={{ width: 180 }}
          value={filters.client ?? undefined}
          options={clientOptions}
          onChange={(v) => set({ client: v ?? null })}
        />
        <Select
          size="small" showSearch allowClear optionFilterProp="label" placeholder="Contact person"
          style={{ width: 160 }}
          value={filters.contact ?? undefined}
          options={contactOptions}
          onChange={(v) => set({ contact: v ?? null })}
        />
        <Select
          size="small" showSearch allowClear optionFilterProp="label" placeholder="Cashier"
          style={{ width: 140 }}
          value={filters.cashier ?? undefined}
          options={cashierOptions}
          onChange={(v) => set({ cashier: v ?? null })}
        />
        <DateRangeFilter
          size="small"
          style={{ width: 230 }}
          placeholder={['Paid from', 'to']}
          value={filters.from && filters.to ? [dayjs(filters.from), dayjs(filters.to)] : null}
          onChange={(d) =>
            set({
              from: d?.[0]?.format('YYYY-MM-DD') ?? null,
              to: d?.[1]?.format('YYYY-MM-DD') ?? null,
            })
          }
        />
        <Segmented<StatusFilter>
          size="small"
          value={filters.status}
          onChange={(status) => set({ status })}
          options={[
            { value: 'ALL', label: `All (${baseRows.length})` },
            ...STATES.map((s) => ({
              value: s,
              label: (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {swatch(ROW_COLOR[s])}
                  {STATE_META[s].label} ({counts[s]})
                </span>
              ),
            })),
          ]}
        />
        {dirty && (
          <Button size="small" type="link" icon={<ClearOutlined />}
            onClick={() => setFilters(createDefaultFilters())}>
            Clear
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Text type="secondary" style={{ fontSize: 12 }}>{rows.length} of {data.length}</Text>
          <Popover placement="bottomRight" title="Legend" content={<Legend />}>
            <Button size="small" type="text" aria-label="Legend" icon={<InfoCircleOutlined />} />
          </Popover>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>
            Refresh
          </Button>
        </div>
      </div>

      {/* Totals */}
      <div className="bg-white border-b border-slate-200 px-3 py-1 flex items-center gap-6" style={{ fontSize: 12 }}>
        {([['Total Expense', totals.total], ['Posted', totals.posted], ['Remaining', totals.remaining]] as const).map(
          ([label, value]) => (
            <span key={label}>
              <Text type="secondary" style={{ fontSize: 12 }}>{label}: </Text>
              <Text strong style={{ fontSize: 12 }}>{formatCurrency(value)}</Text>
            </span>
          ),
        )}
      </div>

      <div ref={tableWrapRef} style={{ background: '#fff' }}>
        <Table<MergedStiGroup>
          rowKey="id"
          size="small"
          tableLayout="fixed"
          loading={query.isLoading}
          columns={columns}
          dataSource={rows}
          scroll={{ x: 1765, y: tableY }}
          locale={{
            emptyText: query.isError
              ? 'Could not load SI expenses. Press Refresh to try again.'
              : 'No SI expenses for the selected dates and filters',
          }}
          pagination={{
            pageSize: 50,
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
            showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
            size: 'small',
            style: { margin: '4px 12px' },
          }}
          rowClassName={(r) => `sti-row-${getAccountingState(r)}`}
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
    </>
  );
}