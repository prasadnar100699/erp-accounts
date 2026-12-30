// purchase-expense/components/ImportationTab.tsx
import { useMemo, useState } from 'react';
import { Button, Card, Input, Tabs, Typography } from 'antd';
import {
  ClearOutlined, DownloadOutlined, EyeOutlined, FileDoneOutlined, FileTextOutlined,
  PlusOutlined, ReloadOutlined, SearchOutlined,
} from '@ant-design/icons';
import { useFillHeight } from '@/features/expenses/employee-expense/hooks/useFillHeight';
import type { usePurchaseExpenses } from '../hooks/usePurchaseExpenses';
import type { useCashPending } from '../hooks/useCashPending';
import type { usePurchaseExpenseFilters } from '../hooks/usePurchaseExpenseFilters';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import type { PendingAllocation } from '../types/cashAllocation.types';
import type { PurchaseExpenseFilterOptions } from '../types/filters.types';
import { formatAmount } from '../utils/formatters';
import { exportPurchaseExpensesCsv } from '../utils/exportCsv';
import { isForeignCurrency } from '../utils/purchaseExpense.utils';
import { PurchaseExpenseFilters } from './PurchaseExpenseFilters';
import { PurchaseExpenseTable } from './PurchaseExpenseTable';
import { PurchaseExpenseCashAllocationTable } from './PurchaseExpenseCashAllocationTable';
import {
  bankState, cashState, LegendPopover, ROW_CSS, StatusSegmented, type RowState,
} from './listUi';

const { Text } = Typography;

const ACTIONS = [
  { icon: <EyeOutlined />, label: 'View details', color: '#64748B' },
  { icon: <FileTextOutlined />, label: 'Book expense', color: '#722ED1' },
  { icon: <PlusOutlined />, label: 'Create payment', color: '#1677FF' },
  { icon: <FileDoneOutlined />, label: 'Voucher print preview', color: '#13C2C2' },
];

interface Props {
  tab: 'bank' | 'cash';
  onTabChange: (t: 'bank' | 'cash') => void;
  pe: ReturnType<typeof usePurchaseExpenses>;
  cash: ReturnType<typeof useCashPending>;
  peFilters: ReturnType<typeof usePurchaseExpenseFilters>;
  options: PurchaseExpenseFilterOptions;
  onRefresh: () => void;
  onCreate: () => void;
  onView: (r: PurchaseExpense) => void;
  onBookExpense: (r: PurchaseExpense) => void;
  onCreatePayment: (r: PurchaseExpense) => void;
  onDownloadVoucher: (r: PurchaseExpense) => void;
  onCashView: (r: PendingAllocation) => void;
  onCashBook: (r: PendingAllocation) => void;
  onCashAllocate: (r: PendingAllocation) => void;
  onCashVoucher: (r: PendingAllocation) => void;
}

export function ImportationTab(p: Props) {
  const { tab, pe, cash, peFilters } = p;
  const isBank = tab === 'bank';
  const [rowFilter, setRowFilter] = useState<RowState | 'ALL'>('ALL');
  const { ref, y } = useFillHeight();

  const view = useMemo(() => {
    const counts: Record<RowState, number> = { NOT_BOOKED: 0, IN_PROGRESS: 0, PAID: 0, CANCELLED: 0 };
    pe.filtered.length && isBank && pe.filtered.forEach((r) => { counts[bankState(r)] += 1; });
    !isBank && cash.cashPending.forEach((r) => { counts[cashState(r)] += 1; });
    const bank = pe.filtered.filter((r) => rowFilter === 'ALL' || bankState(r) === rowFilter);
    const cashRows = cash.cashPending.filter((r) => rowFilter === 'ALL' || cashState(r) === rowFilter);
    // Local-currency values only: foreign amounts are never added to local ones.
    const values = isBank
      ? bank.map((r) => (isForeignCurrency(r) ? r.amountLocal : r.amount))
      : cashRows.map((r) => r.localAmount);
    return {
      counts, bank, cashRows,
      total: values.reduce<number>((s, v) => s + Number(v ?? 0), 0),
      missing: values.filter((v) => v == null).length,
    };
  }, [pe.filtered, cash.cashPending, rowFilter, isBank]);

  const all = isBank ? pe.filtered.length : cash.cashPending.length;
  const shown = isBank ? view.bank.length : view.cashRows.length;
  const hasFilters = isBank ? peFilters.hasBankFilters : peFilters.hasCashFilters;
  const dirty = hasFilters || !!peFilters.filters.search || rowFilter !== 'ALL';
  const clearAll = () => { peFilters.resetFilters(); setRowFilter('ALL'); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', background: '#f5f6f8' }}>
      <style>{ROW_CSS}</style>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey={tab}
          onChange={(k) => { setRowFilter('ALL'); p.onTabChange(k as 'bank' | 'cash'); }}
          items={[
            { key: 'bank', label: `Bank / Cheque (${pe.expenses.length})` },
            { key: 'cash', label: `Cash Allocation (${cash.cashPending.length})` },
          ]}
        />
      </Card>

      <div className="flex flex-wrap items-center bg-white">
        <Input
          size="small"
          className="ml-3"
          placeholder="Invoice, container, account, remarks…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={peFilters.filters.search}
          onChange={(e) => peFilters.setSearch(e.target.value)}
          allowClear
          style={{ width: 250 }}
        />
        <PurchaseExpenseFilters
          tab={tab}
          filters={peFilters.filters}
          options={p.options}
          setFilters={peFilters.setFilters}
          onReset={clearAll}
          hasActiveFilters={false}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-slate-50 border-y border-slate-200 px-3 py-1">
        <StatusSegmented value={rowFilter} counts={view.counts} total={all} onChange={setRowFilter} />
        {dirty && (
          <Button size="small" type="link" icon={<ClearOutlined />} onClick={clearAll}>Clear</Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Text type="secondary" style={{ fontSize: 12 }}>{shown} of {all}</Text>
          <LegendPopover actions={ACTIONS} />
          {isBank && (
            <Button size="small" icon={<DownloadOutlined />} disabled={!shown}
              onClick={() => exportPurchaseExpensesCsv(view.bank)}>
              Export CSV
            </Button>
          )}
          <Button size="small" icon={<ReloadOutlined />} onClick={p.onRefresh}
            loading={isBank ? pe.loading : cash.loading}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="bg-white border-b border-slate-200 px-3 py-1" style={{ fontSize: 12 }}>
        <Text type="secondary" style={{ fontSize: 12 }}>Total (local): </Text>
        <Text strong style={{ fontSize: 12 }}>{formatAmount(view.total)}</Text>
        {view.missing > 0 && (
          <Text type="warning" style={{ fontSize: 12, marginLeft: 12 }}>
            {view.missing} without a local value, not included
          </Text>
        )}
      </div>

      <div ref={ref} style={{ background: '#fff' }}>
        {isBank ? (
          <PurchaseExpenseTable
            data={view.bank}
            loading={pe.loading}
            scrollY={y}
            hasFilters={dirty}
            onResetFilters={clearAll}
            onCreate={p.onCreate}
            onView={p.onView}
            onBookExpense={p.onBookExpense}
            onCreatePayment={p.onCreatePayment}
            onDownloadVoucher={p.onDownloadVoucher}
          />
        ) : (
          <PurchaseExpenseCashAllocationTable
            data={view.cashRows}
            loading={cash.loading}
            scrollY={y}
            onView={p.onCashView}
            onBookExpense={p.onCashBook}
            onAddEntries={p.onCashAllocate}
            onDownloadVoucher={p.onCashVoucher}
          />
        )}
      </div>
    </div>
  );
}