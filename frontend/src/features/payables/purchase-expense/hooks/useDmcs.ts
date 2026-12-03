import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { message } from 'antd';
import { getDmcs } from '../api/dmcApi';
import type { Dmc } from '../types/dmc.types';
import type { DmcFilters } from '../types/filters.types';
import {
  hasActiveQuery,
  todayForApi,
  toFilterQuery,
} from '../utils/filters.utils';
import { useDebouncedValue } from './useDebouncedValue';

const createDefaultFilters = (): DmcFilters => {
  const today = todayForApi();
  return {
    search: '',
    dateField: 'dmc_date',
    dateFrom: today,
    dateTo: today,
    paymentPurpose: 'ALL',
    bankKey: 'ALL',
    reimbursementStatus: 'ALL',
    accountingStatus: 'ALL',
    cashStatus: 'ALL',
  };
};

/** Loads DMCs, filtered by the backend. */
export function useDmcs(companyKey: number | null, enabled: boolean) {
  const [dmcs, setDmcs] = useState<Dmc[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<DmcFilters>(createDefaultFilters);
  const search = useDebouncedValue(filters.search);
  const latestRequest = useRef(0);

  const query = toFilterQuery({
    date_field: filters.dateField,
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    search,
    payment_purpose: filters.paymentPurpose,
    bank_key: filters.bankKey,
    reimbursement_status: filters.reimbursementStatus,
    accounting_status: filters.accountingStatus,
    cash_status: filters.cashStatus,
  });
  const queryKey = JSON.stringify(query);

  const refresh = useCallback(async () => {
    const requestId = ++latestRequest.current;

    if (companyKey === null) {
      setDmcs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await getDmcs(companyKey, JSON.parse(queryKey));
      if (requestId === latestRequest.current) setDmcs(data.items);
    } catch {
      if (requestId !== latestRequest.current) return;
      message.error('Failed to load DMCs');
      setDmcs([]);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [companyKey, queryKey]);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const setSearch = useCallback((value: string) => {
    setFilters((current) => ({ ...current, search: value }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(createDefaultFilters());
  }, []);

  const totals = useMemo(
    () => ({
      total: dmcs.reduce((s, d) => s + Number(d.totalAmount ?? 0), 0),
      reimbursable: dmcs.reduce((s, d) => s + Number(d.reimbursableAmount ?? 0), 0),
    }),
    [dmcs],
  );

  return {
    dmcs,
    /** Same as `dmcs`: the backend already returns the filtered list. */
    filtered: dmcs,
    totals,
    loading,
    search: filters.search,
    setSearch,
    filters,
    setFilters,
    resetFilters,
    hasActiveFilters: hasActiveQuery(query) || !!filters.search,
    refresh,
  };
}
