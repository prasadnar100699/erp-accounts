// src/features/expense/hooks/useExpenseFilters.ts
import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import type { ExpenseFilters, PaymentStatus } from '../types/expense.types';

export function useExpenseFilters() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<PaymentStatus | 'All'>('All');
  const [client, setClient] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => [dayjs(), dayjs()],
  );

  const filters: Partial<ExpenseFilters> = useMemo(
    () => ({
      search,
      status,
      client,
      dateRange: dateRange
        ? ([dateRange[0].format('YYYY-MM-DD'), dateRange[1].format('YYYY-MM-DD')] as [string, string])
        : null,
    }),
    [search, status, client, dateRange],
  );

  return {
    search, setSearch,
    status, setStatus,
    client, setClient,
    dateRange, setDateRange,
    filters,
  };
}