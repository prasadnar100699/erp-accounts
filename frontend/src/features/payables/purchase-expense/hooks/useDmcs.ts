import { useCallback, useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { getDmcs } from '../api/dmcApi';
import type { Dmc } from '../types/dmc.types';

/** Loads DMCs. Fetches whenever `enabled` becomes true (i.e. the DMC tab is opened). */
export function useDmcs(companyKey: number | null, enabled: boolean) {
  const [dmcs, setDmcs] = useState<Dmc[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const refresh = useCallback(async () => {
    if (companyKey === null) {
      setDmcs([]);
      return;
    }
    setLoading(true);
    try {
      const data = await getDmcs(companyKey);
      setDmcs(data.items);
    } catch {
      message.error('Failed to load DMCs');
      setDmcs([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey]);

  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  const filtered = useMemo(() => {
    if (!search.trim()) return dmcs;
    const q = search.toLowerCase();
    return dmcs.filter(
      (d) =>
        d.dmcNumber?.toLowerCase().includes(q) ||
        d.voucherNumber?.toLowerCase().includes(q) ||
        d.paymentPurpose?.toLowerCase().includes(q) ||
        d.modeOfPayment?.toLowerCase().includes(q) ||
        d.chequeNumber?.toLowerCase().includes(q),
    );
  }, [dmcs, search]);

  const totals = useMemo(
    () => ({
      total: filtered.reduce((s, d) => s + Number(d.totalAmount ?? 0), 0),
      reimbursable: filtered.reduce((s, d) => s + Number(d.reimbursableAmount ?? 0), 0),
    }),
    [filtered],
  );

  return { dmcs, filtered, totals, loading, search, setSearch, refresh };
}