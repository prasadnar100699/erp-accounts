import { Button } from 'antd';
import type {
  PurchaseExpenseFilterOptions,
  PurchaseExpenseFilters as Filters,
} from '../types/filters.types';
import { toOptions } from '../utils/filters.utils';
import { DateRangeFilter } from './DateRangeFilter';
import { FilterSelect } from './FilterSelect';

interface Props {
  tab: 'bank' | 'cash';
  filters: Filters;
  options: PurchaseExpenseFilterOptions;
  setFilters: (f: Filters) => void;
  onReset: () => void;
  hasActiveFilters: boolean;
}

export function PurchaseExpenseFilters({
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
      <DateRangeFilter
        from={filters.dateFrom}
        to={filters.dateTo}
        onChange={(dateFrom, dateTo) =>
          setFilters({ ...filters, dateFrom, dateTo })
        }
      />

      {tab === 'bank' ? (
        <>
          <FilterSelect
            value={filters.status}
            allLabel="All Status"
            onChange={(v) => set('status', v)}
            options={[
              { value: 'NOT_BOOKED', label: 'Not Booked' },
              { value: 'EXPENSE_BOOKED', label: 'Expense Booked' },
              { value: 'POSTED', label: 'Posted' },
              { value: 'PAID', label: 'Paid' },
            ]}
          />
          <FilterSelect
            value={filters.paymentMethod}
            allLabel="All Methods"
            width={140}
            onChange={(v) => set('paymentMethod', v)}
            options={toOptions(options.paymentMethods)}
          />
          <FilterSelect
            value={filters.bankKey}
            allLabel="All Banks"
            onChange={(v) => set('bankKey', v)}
            options={options.banks}
          />
        </>
      ) : (
        <FilterSelect
          value={filters.cashStatus}
          allLabel="All Cash Status"
          onChange={(v) => set('cashStatus', v)}
          options={[
            { value: 'NOT_PAID', label: 'Cash not paid' },
            { value: 'CASH_PAID', label: 'Allocation pending' },
            { value: 'PAID', label: 'Allocated' },
          ]}
        />
      )}

      <FilterSelect
        value={filters.accountType}
        allLabel="All Account Types"
        width={180}
        onChange={(v) => set('accountType', v)}
        options={toOptions(options.accountTypes)}
      />
      <FilterSelect
        value={filters.supportingAccountKey}
        allLabel="All Supporting Accounts"
        width={200}
        onChange={(v) => set('supportingAccountKey', v)}
        options={options.supportingAccounts}
      />
      <FilterSelect
        value={filters.currencyCode}
        allLabel="All Currencies"
        width={130}
        onChange={(v) => set('currencyCode', v)}
        options={toOptions(options.currencies)}
      />
      <FilterSelect
        value={filters.transportMode}
        allLabel="All Transport"
        width={130}
        onChange={(v) => set('transportMode', v)}
        options={toOptions(options.transportModes)}
      />
      <FilterSelect
        value={filters.reimbursement}
        allLabel="All Claims"
        width={140}
        onChange={(v) => set('reimbursement', v)}
        options={[
          { value: 'YES', label: 'Reimbursement' },
          { value: 'NO', label: 'Normal' },
        ]}
      />

      {hasActiveFilters && (
        <Button size="small" onClick={onReset}>
          Reset
        </Button>
      )}
    </div>
  );
}
