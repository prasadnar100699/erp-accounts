import { useCallback, useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { getPendingCashAllocations } from '../api/purchaseExpensePaymentApi';
import type { PendingAllocation } from '../types/cashAllocation.types';

/** Loads cash payments waiting for allocation. Fetches whenever `enabled` becomes true. */
export function useCashPending(companyKey: number | null, enabled: boolean) {
  const [cashPending, setCashPending] = useState<PendingAllocation[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (companyKey === null) {
      setCashPending([]);
      return;
    }
    setLoading(true);
    try {
      setCashPending(await getPendingCashAllocations(companyKey));
    } catch {
      message.error('Failed to load cash allocations');
      setCashPending([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey]);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const localTotal = useMemo(
    () => cashPending.reduce((sum, r) => sum + Number(r.localAmount ?? 0), 0),
    [cashPending],
  );

  return { cashPending, loading, localTotal, refresh };
}