import { useState, useCallback, useMemo } from 'react';
import type { PurchaseExpenseFilters } from '../types/purchaseExpense.types';

const defaultFilters: PurchaseExpenseFilters = {
  search: '',
  dateFrom: null,
  dateTo: null,
  status: 'ALL',
  paymentMethod: 'ALL',
  transportMode: 'ALL',
  isReimbursement: 'ALL',
  type: 'ALL',
  page: 1,
  pageSize: 50,
};

export function usePurchaseExpenseFilters() {
  const [filters, setFilters] = useState<PurchaseExpenseFilters>(defaultFilters);

  const resetFilters = useCallback(() => {
    setFilters(defaultFilters);
  }, []);

  const hasActiveFilters = useMemo(() => {
    return (
      filters.search !== '' ||
      filters.dateFrom !== null ||
      filters.dateTo !== null ||
      filters.status !== 'ALL' ||
      filters.paymentMethod !== 'ALL' ||
      filters.transportMode !== 'ALL' ||
      filters.isReimbursement !== 'ALL' ||
      (filters.type != null && filters.type !== 'ALL')
    );
  }, [filters]);

  return { filters, setFilters, resetFilters, hasActiveFilters };
}