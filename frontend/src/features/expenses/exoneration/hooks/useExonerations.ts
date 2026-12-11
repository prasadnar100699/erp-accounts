import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { message } from 'antd';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import {
  todayForApi,
  toFilterQuery,
} from '@/features/payables/purchase-expense/utils/filters.utils';
import { useDebouncedValue } from '@/features/payables/purchase-expense/hooks/useDebouncedValue';
import { getExonerations } from '../api/exonerationApi';

export interface ExonerationFilters {
  search: string;
  dateFrom: string;
  dateTo: string;
  status: string;
}

const createDefaultFilters = (): ExonerationFilters => {
  const today = todayForApi();
  return {
    search: '',
    dateFrom: today,
    dateTo: today,
    status: 'ALL',
  };
};

export function useExonerations(companyKey: number | null) {
  const [items, setItems] = useState<PurchaseExpense[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<ExonerationFilters>(createDefaultFilters);
  const search = useDebouncedValue(filters.search);
  const latestRequest = useRef(0);

  const query = toFilterQuery({
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    search,
    status: filters.status,
  });
  const queryKey = JSON.stringify(query);

  const refresh = useCallback(async () => {
    const requestId = ++latestRequest.current;
    if (companyKey === null) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await getExonerations(companyKey, JSON.parse(queryKey));
      if (requestId === latestRequest.current) setItems(data);
    } catch {
      if (requestId !== latestRequest.current) return;
      message.error('Failed to load exonerations');
      setItems([]);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [companyKey, queryKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const totals = useMemo(
    () => ({
      totalAmount: items.reduce(
        (sum, r) => sum + Number(r.exonerationAmount ?? r.amount ?? 0),
        0,
      ),
      penaltyAmount: items.reduce(
        (sum, r) => sum + Number(r.exonerationPenaltyAmount ?? 0),
        0,
      ),
    }),
    [items],
  );

  const resetFilters = useCallback(() => {
    setFilters(createDefaultFilters());
  }, []);

  return {
    items,
    loading,
    filters,
    setFilters,
    resetFilters,
    totals,
    refresh,
  };
}
