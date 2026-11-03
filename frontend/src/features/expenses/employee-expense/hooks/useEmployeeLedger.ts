import { useCallback, useEffect, useState } from 'react';
import { getEmployeeLedger, type EmployeeLedger } from '../api/employeeExpenseApi';

export function useEmployeeLedger(employeeId: number | null | undefined, enabled: boolean) {
  const [ledger, setLedger] = useState<EmployeeLedger | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!employeeId) {
      setLedger(null);
      return;
    }
    setLoading(true);
    try {
      setLedger(await getEmployeeLedger(employeeId));
    } catch {
      setLedger(null);
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    setLedger(null); // never carry a previous employee's ledger over
    if (enabled) refresh();
  }, [enabled, refresh]);

  return { ledger, loading, refresh };
}