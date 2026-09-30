import { Select, DatePicker, Button } from 'antd';
import dayjs from 'dayjs';
import type { PurchaseExpenseFilters as Filters } from '../types/purchaseExpense.types';

const { RangePicker } = DatePicker;

interface Props {
  filters: Filters;
  setFilters: (f: Filters) => void;
  onReset: () => void;
  hasActiveFilters: boolean;
}

export function PurchaseExpenseFilters({
  filters,
  setFilters,
  onReset,
  hasActiveFilters,
}: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2 px-5 py-2 border-b border-slate-100 bg-white">
      <Select
        value={filters.type ?? 'ALL'}
        onChange={(v) => setFilters({ ...filters, type: v })}
        style={{ width: 160 }}
        size="small"
        options={[
          { value: 'ALL', label: 'All Types' },
          { value: 'Purchase Expense', label: 'Purchase Expense' },
          { value: 'Exoneration', label: 'Exoneration' },
        ]}
      />

      <Select
        value={filters.status}
        onChange={(v) => setFilters({ ...filters, status: v })}
        style={{ width: 150 }}
        size="small"
        options={[
          { value: 'ALL', label: 'All Status' },
          { value: 'DRAFT', label: 'Draft' },
          { value: 'POSTED', label: 'Posted' },
          { value: 'PAYMENT_CREATED', label: 'Payment Created' },
          { value: 'BANK_SLIP_GENERATED', label: 'Bank Slip Generated' },
          { value: 'PAID', label: 'Paid' },
          { value: 'PARTIAL', label: 'Partial' },
          { value: 'CANCELLED', label: 'Cancelled' },
        ]}
      />

      <Select
        value={filters.paymentMethod}
        onChange={(v) => setFilters({ ...filters, paymentMethod: v })}
        style={{ width: 140 }}
        size="small"
        options={[
          { value: 'ALL', label: 'All Methods' },
          { value: 'BANK', label: 'Bank' },
          { value: 'CASH', label: 'Cash' },
          { value: 'CHEQUE', label: 'Cheque' },
        ]}
      />

      <Select
        value={filters.transportMode}
        onChange={(v) => setFilters({ ...filters, transportMode: v })}
        style={{ width: 140 }}
        size="small"
        options={[
          { value: 'ALL', label: 'All Transport' },
          { value: 'LOCAL', label: 'Local' },
          { value: 'SEA', label: 'Sea' },
          { value: 'AIR', label: 'Air' },
          { value: 'ROAD', label: 'Road' },
        ]}
      />

      <Select
        value={filters.isReimbursement}
        onChange={(v) => setFilters({ ...filters, isReimbursement: v })}
        style={{ width: 130 }}
        size="small"
        options={[
          { value: 'ALL', label: 'All Claims' },
          { value: 'YES', label: 'Reimbursement' },
          { value: 'NO', label: 'Normal' },
        ]}
      />

      <RangePicker
        size="small"
        value={
          filters.dateFrom && filters.dateTo
            ? [dayjs(filters.dateFrom), dayjs(filters.dateTo)]
            : null
        }
        onChange={(dates) => {
          setFilters({
            ...filters,
            dateFrom: dates?.[0]?.format('YYYY-MM-DD') ?? null,
            dateTo: dates?.[1]?.format('YYYY-MM-DD') ?? null,
          });
        }}
      />

      {hasActiveFilters && (
        <Button size="small" onClick={onReset}>
          Reset
        </Button>
      )}
    </div>
  );
}