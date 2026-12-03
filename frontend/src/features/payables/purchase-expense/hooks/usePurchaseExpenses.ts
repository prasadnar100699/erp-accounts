import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { message } from 'antd';
import { getPurchaseExpenses } from '../api/purchaseExpenseApi';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import type { FilterQuery } from '../types/filters.types';
import { calcPurchaseExpenseTotals } from '../utils/purchaseExpense.utils';

/** Loads Bank / Cheque expenses. All filtering happens on the backend. */
export function usePurchaseExpenses(
  companyKey: number | null,
  query: FilterQuery,
) {
  const [expenses, setExpenses] = useState<PurchaseExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const latestRequest = useRef(0);
  // Stable dependency: refetch only when a filter value really changes.
  const queryKey = JSON.stringify(query);

  const refresh = useCallback(async () => {
    const requestId = ++latestRequest.current;

    if (companyKey === null) {
      setExpenses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await getPurchaseExpenses(companyKey, JSON.parse(queryKey));
      // Ignore a slow response for filters that have since changed.
      if (requestId === latestRequest.current) setExpenses(data?.items ?? []);
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      console.error(err);
      message.error('Failed to load purchase expenses');
      setExpenses([]);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [companyKey, queryKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const totals = useMemo(
    () => calcPurchaseExpenseTotals(expenses),
    [expenses],
  );

  return {
    expenses,
    /** Same as `expenses`: the backend already returns the filtered list. */
    filtered: expenses,
    totals,
    loading,
    refresh,
  };
}
