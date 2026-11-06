import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { message } from 'antd';
import { getAdvanceExpenses, getExpenseClaims } from '../api/employeeExpenseApi';
import type { AdvanceExpense, ExpenseClaim } from '../types/employeeExpense.types';
import { filterAdvances, filterClaims } from '../utils/employeeExpense.utils';

/** Loads HRMS advance entries. Fetches whenever `enabled` becomes true (tab opened). */
export function useAdvanceExpenses(companyKey: number | null, enabled: boolean) {
  const [items, setItems] = useState<AdvanceExpense[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const bookedIds = useRef(new Set<number>());
  const paidIds = useRef(new Set<number>());

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await getAdvanceExpenses(companyKey);
      setItems(rows.map((row) => ({
        ...row,
        expenseBooked: row.expenseBooked || bookedIds.current.has(row.id),
        paymentPosted: row.paymentPosted || paidIds.current.has(row.id),
      }))); // null -> param omitted, backend uses JWT company
    } catch (err) {
      console.error('advance load failed', err);
      message.error('Failed to load advance expense entries');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey]);

  const markBooked = useCallback((id: number) => {
    bookedIds.current.add(id);
    setItems((rows) =>
      rows.map((row) => (row.id === id ? { ...row, expenseBooked: true } : row)),
    );
  }, []);

  const markPaid = useCallback((id: number) => {
    paidIds.current.add(id);
    setItems((rows) =>
      rows.map((row) => (row.id === id ? { ...row, paymentPosted: true } : row)),
    );
  }, []);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const filtered = useMemo(() => filterAdvances(items, search), [items, search]);
  return { items, filtered, loading, search, setSearch, refresh, markBooked, markPaid };
}

/** Loads HRMS expense claim entries. */
export function useExpenseClaims(companyKey: number | null, enabled: boolean) {
  const [items, setItems] = useState<ExpenseClaim[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const bookedIds = useRef(new Set<number>());
  const paidIds = useRef(new Set<number>());

  const refresh = useCallback(async () => {
    if (companyKey === null) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const rows = await getExpenseClaims(companyKey);
      setItems(rows.map((row) => ({
        ...row,
        expenseBooked: row.expenseBooked || bookedIds.current.has(row.id),
        paymentPosted: row.paymentPosted || paidIds.current.has(row.id),
      })));
    } catch {
      message.error('Failed to load expense entries');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey]);

  const markBooked = useCallback((id: number) => {
    bookedIds.current.add(id);
    setItems((rows) =>
      rows.map((row) => (row.id === id ? { ...row, expenseBooked: true } : row)),
    );
  }, []);

  const markPaid = useCallback((id: number) => {
    paidIds.current.add(id);
    setItems((rows) =>
      rows.map((row) => (row.id === id ? { ...row, paymentPosted: true } : row)),
    );
  }, []);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const filtered = useMemo(() => filterClaims(items, search), [items, search]);
  return { items, filtered, loading, search, setSearch, refresh, markBooked, markPaid };
}
