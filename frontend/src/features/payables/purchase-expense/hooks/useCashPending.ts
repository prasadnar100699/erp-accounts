import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { message } from 'antd';
import { getPendingCashAllocations } from '../api/purchaseExpensePaymentApi';
import type { PendingAllocation } from '../types/cashAllocation.types';
import type { FilterQuery } from '../types/filters.types';

/** Loads cash expenses with their allocation status, filtered by the backend. */
export function useCashPending(
  companyKey: number | null,
  enabled: boolean,
  query: FilterQuery = {},
) {
  const [cashPending, setCashPending] = useState<PendingAllocation[]>([]);
  const [loading, setLoading] = useState(false);
  const latestRequest = useRef(0);
  const queryKey = JSON.stringify(query);

  const refresh = useCallback(async () => {
    const requestId = ++latestRequest.current;

    if (companyKey === null) {
      setCashPending([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await getPendingCashAllocations(
        companyKey,
        JSON.parse(queryKey),
      );
      if (requestId === latestRequest.current) setCashPending(rows);
    } catch {
      if (requestId !== latestRequest.current) return;
      message.error('Failed to load cash allocations');
      setCashPending([]);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [companyKey, queryKey]);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const localTotal = useMemo(
    () => cashPending.reduce((sum, r) => sum + Number(r.localAmount ?? 0), 0),
    [cashPending],
  );

  return { cashPending, loading, localTotal, refresh };
}
