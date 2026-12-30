import { Button, Select } from 'antd';
import type {
  DmcFilterOptions,
  DmcFilters as Filters,
} from '../types/filters.types';
import { toOptions } from '../utils/filters.utils';
import { DateRangeFilter } from './DateRangeFilter';
import { FilterSelect } from './FilterSelect';

interface Props {
  tab: 'bank' | 'cash';
  filters: Filters;
  options: DmcFilterOptions;
  setFilters: (f: Filters) => void;
  onReset: () => void;
  hasActiveFilters: boolean;
}

export function DmcFilters({
  tab,
  filters,
  options,
  setFilters,
  onReset,
  hasActiveFilters,
}: Props) {
  const set = <K extends keyof Filters>(key: K, value: string) =>
    setFilters({ ...filters, [key]: value as Filters[K] });

  return (
    <div className="flex flex-wrap items-center gap-2 px-5 py-2 border-b border-slate-100 bg-white">
      {/* Date range is deliberately the first filter in the row. */}
      <DateRangeFilter
        from={filters.dateFrom}
        to={filters.dateTo}
        onChange={(dateFrom, dateTo) =>
          setFilters({ ...filters, dateFrom, dateTo })
        }
      />
      <Select
        size="small"
        style={{ width: 130 }}
        value={filters.dateField}
        onChange={(v) => set('dateField', v)}
        options={[
          { value: 'dmc_date', label: 'DMC Date' },
          { value: 'entry_date', label: 'Entry Date' },
          { value: 'cheque_date', label: 'Payment Date' },
        ]}
      />
      <FilterSelect
        value={filters.paymentPurpose}
        allLabel="All Purposes"
        width={200}
        onChange={(v) => set('paymentPurpose', v)}
        options={toOptions(options.paymentPurposes)}
      />
      <FilterSelect
        value={filters.bankKey}
        allLabel="All Banks"
        onChange={(v) => set('bankKey', v)}
        options={options.banks}
      />
      <FilterSelect
        value={filters.reimbursementStatus}
        allLabel="All Reimbursement"
        width={180}
        onChange={(v) => set('reimbursementStatus', v)}
        options={toOptions([
          'Reimbursable',
          'Partially Reimbursable',
          'No Reimbursable',
        ])}
      />
      {tab === 'bank' ? (
        <FilterSelect
          value={filters.accountingStatus}
          allLabel="All Status"
          width={160}
          onChange={(v) => set('accountingStatus', v)}
          options={[
            { value: 'NOT_BOOKED', label: 'Not Booked' },
            { value: 'EXPENSE_BOOKED', label: 'Expense Booked' },
            { value: 'PAYMENT_ALLOCATED', label: 'Payment Allocated' },
            { value: 'REIMBURSED', label: 'Reimbursed' },
          ]}
        />
      ) : (
        <FilterSelect
          value={filters.cashStatus}
          allLabel="All Status"
          width={160}
          onChange={(v) => set('cashStatus', v)}
          options={[
            { value: 'NOT_PAID', label: 'Cash not paid' },
            { value: 'CASH_PAID', label: 'Cash paid' },
            { value: 'PAID', label: 'Allocated' },
          ]}
        />
      )}

      {hasActiveFilters && (
        <Button size="small" onClick={onReset}>
          Reset
        </Button>
      )}
    </div>
  );
}
