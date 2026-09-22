import { useCallback, useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { getPurchaseExpenses } from '../api/purchaseExpenseApi';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { usePurchaseExpenseFilters } from './usePurchaseExpenseFilters';
import {
  calcPurchaseExpenseTotals,
  filterPurchaseExpenses,
} from '../utils/purchaseExpense.utils';

export function usePurchaseExpenses(companyKey: number | null) {
  const { filters, setFilters, resetFilters, hasActiveFilters } = usePurchaseExpenseFilters();

  const [expenses, setExpenses] = useState<PurchaseExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const refresh = useCallback(async () => {
    if (companyKey === null) {
      setExpenses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await getPurchaseExpenses(companyKey, filters);
      setExpenses(data?.items ?? []);
    } catch (err) {
      console.error(err);
      message.error('Failed to load purchase expenses');
      setExpenses([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey, filters]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const filtered = useMemo(
    () => filterPurchaseExpenses(expenses, search, filters),
    [expenses, search, filters],
  );

  const totals = useMemo(() => calcPurchaseExpenseTotals(filtered), [filtered]);

  const resetAll = useCallback(() => {
    resetFilters();
    setSearch('');
  }, [resetFilters]);

  return {
    expenses,
    filtered,
    totals,
    loading,
    search,
    setSearch,
    filters,
    setFilters,
    resetAll,
    hasActiveFilters: hasActiveFilters || !!search,
    refresh,
  };
}