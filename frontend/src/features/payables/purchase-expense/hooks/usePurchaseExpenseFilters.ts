import { useState, useCallback, useMemo } from 'react';
import dayjs from 'dayjs';
import type { PurchaseExpenseFilters } from '../types/purchaseExpense.types';

const createDefaultFilters = (): PurchaseExpenseFilters => {
  const today = dayjs().format('YYYY-MM-DD');
  return {
    search: '',
    dateFrom: today,
    dateTo: today,
    status: 'ALL',
    paymentMethod: 'ALL',
    transportMode: 'ALL',
    isReimbursement: 'ALL',
    type: 'ALL',
    page: 1,
    pageSize: 50,
  };
};

export function usePurchaseExpenseFilters() {
  const [filters, setFilters] = useState<PurchaseExpenseFilters>(createDefaultFilters);

  const resetFilters = useCallback(() => {
    setFilters(createDefaultFilters());
  }, []);

  const hasActiveFilters = useMemo(() => {
    const today = dayjs().format('YYYY-MM-DD');
    return (
      filters.search !== '' ||
      filters.dateFrom !== today ||
      filters.dateTo !== today ||
      filters.status !== 'ALL' ||
      filters.paymentMethod !== 'ALL' ||
      filters.transportMode !== 'ALL' ||
      filters.isReimbursement !== 'ALL' ||
      (filters.type != null && filters.type !== 'ALL')
    );
  }, [filters]);

  return { filters, setFilters, resetFilters, hasActiveFilters };
}