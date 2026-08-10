import { useCallback, useRef, useState } from 'react';
import { voucherService } from '../services/voucher.service';
import { VoucherDetails } from '../types/voucher';

interface UseVoucherDetailsResult {
  voucher: VoucherDetails | null;
  loading: boolean;
  error: string | null;
  fetchVoucher: (journalId: number, forceRefresh?: boolean) => Promise<void>;
  reset: () => void;
}

/**
 * Lazily loads voucher details for the drill-down modal. Only fires when
 * fetchVoucher() is explicitly called (i.e. on click) — never eagerly
 * loaded alongside the ledger.
 */
export function useVoucherDetails(): UseVoucherDetailsResult {
  const [voucher, setVoucher] = useState<VoucherDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const fetchVoucher = useCallback(async (journalId: number, forceRefresh = false) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const data = await voucherService.getVoucherDetails(journalId, { forceRefresh });
      if (requestIdRef.current === requestId) setVoucher(data);
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number } };
      if (requestIdRef.current === requestId) {
        setError(
          axiosErr.response?.status === 404
            ? 'Voucher not found'
            : 'Failed to load voucher details',
        );
      }
    } finally {
      if (requestIdRef.current === requestId) setLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setVoucher(null);
    setError(null);
    setLoading(false);
  }, []);

  return { voucher, loading, error, fetchVoucher, reset };
}