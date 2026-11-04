import { useCallback, useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { getAdvanceExpenses, getExpenseClaims } from '../api/employeeExpenseApi';
import type { AdvanceExpense, ExpenseClaim } from '../types/employeeExpense.types';
import { filterAdvances, filterClaims } from '../utils/employeeExpense.utils';

/** Loads HRMS advance entries. Fetches whenever `enabled` becomes true (tab opened). */
export function useAdvanceExpenses(companyKey: number | null, enabled: boolean) {
  const [items, setItems] = useState<AdvanceExpense[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await getAdvanceExpenses(companyKey)); // null -> param omitted, backend uses JWT company
    } catch (err) {
      console.error('advance load failed', err);
      message.error('Failed to load advance expense entries');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey]);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const filtered = useMemo(() => filterAdvances(items, search), [items, search]);
  return { items, filtered, loading, search, setSearch, refresh };
}

/** Loads HRMS expense claim entries. */
export function useExpenseClaims(companyKey: number | null, enabled: boolean) {
  const [items, setItems] = useState<ExpenseClaim[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const refresh = useCallback(async () => {
    if (companyKey === null) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      setItems(await getExpenseClaims(companyKey));
    } catch {
      message.error('Failed to load expense entries');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey]);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const filtered = useMemo(() => filterClaims(items, search), [items, search]);
  return { items, filtered, loading, search, setSearch, refresh };
}
