import { useCallback, useMemo, useState } from 'react';
import type { PurchaseExpenseFilters } from '../types/filters.types';
import {
  hasActiveQuery,
  todayForApi,
  toFilterQuery,
} from '../utils/filters.utils';
import { useDebouncedValue } from './useDebouncedValue';

const createDefaultFilters = (): PurchaseExpenseFilters => {
  const today = todayForApi();
  return {
    search: '',
    dateFrom: today,
    dateTo: today,
    accountType: 'ALL',
    supportingAccountKey: 'ALL',
    currencyCode: 'ALL',
    transportMode: 'ALL',
    reimbursement: 'ALL',
    type: 'Purchase Expense',
    status: 'ALL',
    paymentMethod: 'ALL',
    bankKey: 'ALL',
    cashStatus: 'ALL',
  };
};

/** One filter state for both sub-tabs; each tab sends only what applies to it. */
export function usePurchaseExpenseFilters() {
  const [filters, setFilters] =
    useState<PurchaseExpenseFilters>(createDefaultFilters);
  const search = useDebouncedValue(filters.search);

  const resetFilters = useCallback(() => {
    setFilters(createDefaultFilters());
  }, []);

  const setSearch = useCallback((value: string) => {
    setFilters((current) => ({ ...current, search: value }));
  }, []);

  const sharedValues = {
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    search,
    account_type: filters.accountType,
    supporting_account_key: filters.supportingAccountKey,
    currency_code: filters.currencyCode,
    transport_mode: filters.transportMode,
    reimbursement: filters.reimbursement,
  };

  const bankQuery = toFilterQuery({
    ...sharedValues,
    type: filters.type,
    status: filters.status,
    payment_method: filters.paymentMethod,
    bank_key: filters.bankKey,
  });

  const cashQuery = toFilterQuery({
    ...sharedValues,
    status: filters.cashStatus,
  });

  const hasBankFilters = useMemo(
    () => hasActiveQuery(bankQuery),
    [bankQuery],
  );
  const hasCashFilters = useMemo(
    () => hasActiveQuery(cashQuery),
    [cashQuery],
  );

  return {
    filters,
    setFilters,
    setSearch,
    resetFilters,
    bankQuery,
    cashQuery,
    hasBankFilters,
    hasCashFilters,
  };
}
