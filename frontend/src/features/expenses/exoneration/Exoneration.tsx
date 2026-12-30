import { useMemo, useState } from 'react';
import { Button, Card, Input, Popover, Segmented, Select, Tabs, Typography } from 'antd';
import {
  ClearOutlined, EyeOutlined, FileDoneOutlined, FileTextOutlined, InfoCircleOutlined,
  PlusOutlined, ReloadOutlined, SearchOutlined,
} from '@ant-design/icons';
import { useCompany } from '@/context/CompanyContext';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import { DateRangeFilter } from '@/features/payables/purchase-expense/components/DateRangeFilter';
import { FilterSelect } from '@/features/payables/purchase-expense/components/FilterSelect';
import PurchaseExpenseBookExpenseModal from '@/features/payables/purchase-expense/components/PurchaseExpenseBookExpenseModal';
import PurchaseExpenseBookPaymentModal from '@/features/payables/purchase-expense/components/PurchaseExpenseBookPaymentModal';
import { formatAmount } from '@/features/payables/purchase-expense/utils/formatters';
import { todayForApi } from '@/features/payables/purchase-expense/utils/filters.utils';
import '@/features/payables/purchase-expense/styles/purchase-expense.css';

import { useFillHeight } from '../employee-expense/hooks/useFillHeight';
import { useExonerations } from './hooks/useExonerations';
import { useExonerationActions } from './hooks/useExonerationActions';
import { ExonerationTable } from './components/ExonerationTable';
import { ExonerationDetailsDrawer } from './components/ExonerationDetailsDrawer';
import { ROW_STATES, ROW_STATE_KEYS, rowStateOf, type RowState } from './hooks/rowState';

const { Text } = Typography;

type RowFilter = 'ALL' | RowState;
type ExpiryFilter = 'EXPIRED' | 'VALID';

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
      <span style={legendRow}><FileTextOutlined style={{ color: '#722ED1' }} /> Book exoneration</span>
      <span style={legendRow}><PlusOutlined style={{ color: '#1677FF' }} /> Create payment</span>
      <Text strong style={{ fontSize: 12, marginTop: 6 }}>Row colours</Text>
      {ROW_STATE_KEYS.map((s) => (
        <span key={s} style={legendRow}>{swatch(ROW_STATES[s].color)} {ROW_STATES[s].hint}</span>
      ))}
    </div>
  );
}

export default function Exoneration() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;

  const { items, loading, filters, setFilters, resetFilters, refresh } =
    useExonerations(companyKey);
  const { downloadVoucher } = useExonerationActions();
  const { ref: tableWrapRef, y: tableY } = useFillHeight();

  const [container, setContainer] = useState<string | null>(null);
  const [expiry, setExpiry] = useState<ExpiryFilter | null>(null);
  const [rowFilter, setRowFilter] = useState<RowFilter>('ALL');

  const [detailsRow, setDetailsRow] = useState<PurchaseExpense | null>(null);
  const [bookExpenseRow, setBookExpenseRow] = useState<PurchaseExpense | null>(null);
  const [bookPaymentRow, setBookPaymentRow] = useState<PurchaseExpense | null>(null);

  const containerOptions = useMemo(
    () =>
      [...new Set(items.map((r) => String(r.containerNo ?? '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
        .map((value) => ({ value, label: value })),
    [items],
  );

  /** Every filter except row colour, so each colour button can show its own count. */
  const baseRows = useMemo(
    () =>
      items.filter(
        (r) =>
          (!container || String(r.containerNo ?? '').trim() === container) &&
          (!expiry || (expiry === 'EXPIRED') === !!r.exonerationExpired),
      ),
    [items, container, expiry],
  );

  const counts = useMemo(() => {
    const c: Record<RowState, number> = { NOT_BOOKED: 0, IN_PROGRESS: 0, PAID: 0, CANCELLED: 0 };
    baseRows.forEach((r) => {
      c[rowStateOf(r)] += 1;
    });
    return c;
  }, [baseRows]);

  const rows = useMemo(
    () => (rowFilter === 'ALL' ? baseRows : baseRows.filter((r) => rowStateOf(r) === rowFilter)),
    [baseRows, rowFilter],
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (t, r) => ({
          amount: t.amount + Number(r.exonerationAmount ?? r.amount ?? 0),
          penalty: t.penalty + Number(r.exonerationPenaltyAmount ?? 0),
        }),
        { amount: 0, penalty: 0 },
      ),
    [rows],
  );

  const today = todayForApi();
  const dirty =
    !!filters.search || filters.status !== 'ALL' || filters.dateFrom !== today ||
    filters.dateTo !== today || !!container || !!expiry || rowFilter !== 'ALL';

  const clearAll = () => {
    resetFilters();
    setContainer(null);
    setExpiry(null);
    setRowFilter('ALL');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f5f6f8' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey="entries"
          items={[{ key: 'entries', label: `Exonerations (${items.length})` }]}
        />
      </Card>

      {/* Filters */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 flex items-center flex-wrap gap-x-2 gap-y-1.5">
        <Input
          size="small"
          placeholder="Reference, cheque, container, remarks…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          allowClear
          style={{ width: 250 }}
        />
        <Select
          size="small" showSearch allowClear optionFilterProp="label" placeholder="Container"
          style={{ width: 160 }}
          value={container ?? undefined}
          options={containerOptions}
          onChange={(v) => setContainer(v ?? null)}
        />
        <Select<ExpiryFilter>
          size="small" allowClear placeholder="Expiry"
          style={{ width: 120 }}
          value={expiry ?? undefined}
          options={[
            { value: 'EXPIRED', label: 'Expired' },
            { value: 'VALID', label: 'Not expired' },
          ]}
          onChange={(v) => setExpiry(v ?? null)}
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
          options={[
            { value: 'NOT_BOOKED', label: 'Not Booked' },
            { value: 'EXPENSE_BOOKED', label: 'Expense Booked' },
            { value: 'POSTED', label: 'Posted' },
            { value: 'PAID', label: 'Paid' },
          ]}
        />
        <Segmented<RowFilter>
          size="small"
          value={rowFilter}
          onChange={setRowFilter}
          options={[
            { value: 'ALL', label: `All (${baseRows.length})` },
            ...ROW_STATE_KEYS
              .filter((s) => s !== 'CANCELLED' || counts[s] > 0 || rowFilter === s)
              .map((s) => ({
                value: s,
                label: (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {swatch(ROW_STATES[s].color)}
                    {ROW_STATES[s].label} ({counts[s]})
                  </span>
                ),
              })),
          ]}
        />
        {dirty && (
          <Button size="small" type="link" icon={<ClearOutlined />} onClick={clearAll}>
            Clear
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Text type="secondary" style={{ fontSize: 12 }}>{rows.length} of {items.length}</Text>
          <Popover placement="bottomRight" title="Legend" content={<Legend />}>
            <Button size="small" type="text" aria-label="Legend" icon={<InfoCircleOutlined />} />
          </Popover>
          <Button size="small" icon={<ReloadOutlined />} onClick={refresh} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {/* Totals */}
      <div className="bg-white border-b border-slate-200 px-3 py-1 flex items-center gap-6" style={{ fontSize: 12 }}>
        {([['Total Exoneration', totals.amount], ['Total Penalty', totals.penalty]] as const).map(
          ([label, value]) => (
            <span key={label}>
              <Text type="secondary" style={{ fontSize: 12 }}>{label}: </Text>
              <Text strong style={{ fontSize: 12 }}>{formatAmount(value)}</Text>
            </span>
          ),
        )}
      </div>

      <div ref={tableWrapRef} style={{ background: '#fff' }}>
        <ExonerationTable
          data={rows}
          loading={loading}
          scrollY={tableY}
          onView={setDetailsRow}
          onBookExpense={setBookExpenseRow}
          onCreatePayment={setBookPaymentRow}
          onDownloadVoucher={downloadVoucher}
        />
      </div>

      <ExonerationDetailsDrawer
        open={!!detailsRow}
        exoneration={detailsRow}
        onClose={() => setDetailsRow(null)}
      />

      <PurchaseExpenseBookExpenseModal
        open={!!bookExpenseRow}
        expense={bookExpenseRow}
        onClose={() => setBookExpenseRow(null)}
        onSuccess={() => {
          setBookExpenseRow(null);
          refresh();
        }}
      />

      <PurchaseExpenseBookPaymentModal
        open={!!bookPaymentRow}
        expense={bookPaymentRow}
        onClose={() => setBookPaymentRow(null)}
        onSuccess={refresh}
      />
    </div>
  );
}