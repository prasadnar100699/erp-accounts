// frontend/src/features/general-ledger/hooks/useLedgerData.ts
import { useState, useCallback, useRef, useEffect } from 'react';
import api from '@/lib/api';
import type {
  FilterState,
  LedgerApiResponse,
  LedgerEntry,
  LedgerSummary,
  SelectedAccount,
} from '../types';
import { toApiParams } from '../utils/filterHelpers';

interface UseLedgerDataOptions {
  fiscalPeriodId?: number;
  onLoaded?: () => void;
}

export function useLedgerData({ fiscalPeriodId, onLoaded }: UseLedgerDataOptions) {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [availableCurrencies, setAvailableCurrencies] = useState<string[]>([]);
  const [summary, setSummary] = useState<LedgerSummary>({
    opening_balance: 0,
    opening_balance_type: 'DR',
    closing_balance: 0,
    closing_balance_type: 'DR',
  });
  const [totals, setTotals] = useState({ totalDebit: 0, totalCredit: 0 });
  const [selectedAccount, setSelectedAccount] = useState<SelectedAccount | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep the fiscal period id in a ref so `loadLedger` doesn't need to be
  // re-created (and re-subscribed everywhere) every time it changes.
  const fiscalPeriodIdRef = useRef(fiscalPeriodId);
  useEffect(() => {
    fiscalPeriodIdRef.current = fiscalPeriodId;
  }, [fiscalPeriodId]);

  const loadLedger = useCallback(
    async (accountId: number, filters: FilterState) => {
      setLoading(true);
      setError(null);

      try {
        const params = toApiParams(filters, fiscalPeriodIdRef.current);

        const response = await api.get<LedgerApiResponse>(
          `/general-ledger/${accountId}`,
          { params },
        );

        const data = response.data;

        setEntries(data.entries ?? []);
        setAvailableCurrencies(data.available_currencies ?? []);
        setSummary({
          opening_balance: data.opening_balance ?? 0,
          opening_balance_type: data.opening_balance_type ?? 'DR',
          closing_balance: data.closing_balance ?? 0,
          closing_balance_type: data.closing_balance_type ?? 'DR',
        });
        setTotals({
          totalDebit: data.summary?.total_debit ?? 0,
          totalCredit: data.summary?.total_credit ?? 0,
        });
        setSelectedAccount({
          id: accountId,
          code: data.account_code || 'N/A',
          name: data.account_name || 'Unknown',
          currency: data.currency || 'INR',
          account_type: data.account_type || 'Unknown',
          normal_balance: data.normal_balance || 'DEBIT',
        });
      } catch (err: unknown) {
        const axiosErr = err as { response?: { status?: number } };
        console.error('Ledger error:', err);
        setError(
          axiosErr.response?.status === 404
            ? 'Account not found'
            : 'Failed to load ledger data',
        );
      } finally {
        setLoading(false);
        onLoaded?.();
      }
    },
    [onLoaded],
  );

  return {
    entries,
    availableCurrencies,
    summary,
    totals,
    selectedAccount,
    setSelectedAccount,
    loading,
    error,
    loadLedger,
  };
}
