import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { fiscalPeriodAPI } from '../lib/fiscal_period_api';

export interface FiscalPeriod {
  id: number;
  year: number;
  start_date: string;
  end_date: string;
  status: 'OPEN' | 'CLOSED';
  locked: boolean;
  period_name?: string;
}

interface FiscalPeriodContextType {
  currentFiscalPeriod: FiscalPeriod | null;
  allFiscalPeriods: FiscalPeriod[];
  loading: boolean;
  error: string | null;
  switchFiscalPeriod: (fiscalPeriodId: number) => Promise<void>;
  refreshFiscalPeriod: () => Promise<void>;
  getFiscalPeriodParam: () => string;
}

const FiscalPeriodContext =
  createContext<FiscalPeriodContextType | undefined>(undefined);

export const FiscalPeriodProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [currentFiscalPeriod, setCurrentFiscalPeriod] =
    useState<FiscalPeriod | null>(null);

  const { user, isAuthReady } = useAuth();

  const [allFiscalPeriods, setAllFiscalPeriods] =
    useState<FiscalPeriod[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  /**
   * Fetch current fiscal period
   *
   * GET /api/v1/fiscal-periods/current
   */
  const fetchCurrentFiscalPeriod = async () => {
    try {
      setLoading(true);
      setError(null);

      const [periodsResult, currentResult] = await Promise.allSettled([
        fiscalPeriodAPI.listFiscalPeriods(),
        fiscalPeriodAPI.getCurrentFiscalPeriod(),
      ]);

      const periods =
        periodsResult.status === 'fulfilled'
          ? periodsResult.value
          : [];

      const current =
        currentResult.status === 'fulfilled'
          ? currentResult.value
          : null;

      setAllFiscalPeriods(periods);

      if (current) {
        setCurrentFiscalPeriod(current);

        localStorage.setItem(
          'current_fiscal_period_id',
          String(current.id),
        );
      } else if (periods.length > 0) {
        const openPeriod =
          periods.find(
            (period) =>
              period.status === 'OPEN' &&
              !period.locked,
          ) || periods[0];

        setCurrentFiscalPeriod(openPeriod);

        localStorage.setItem(
          'current_fiscal_period_id',
          String(openPeriod.id),
        );

        try {
          await fiscalPeriodAPI.switchFiscalPeriod(
            openPeriod.id,
          );
        } catch {
          // Ignore backend switching failure if the API is unavailable or the
          // fiscal period record is not yet configured on the server.
        }
      } else {
        setCurrentFiscalPeriod(null);
        localStorage.removeItem('current_fiscal_period_id');
      }
    } catch (err) {
      console.error(
        'Error fetching fiscal period:',
        err,
      );

      setCurrentFiscalPeriod(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load fiscal period',
      );
    } finally {
      setLoading(false);
    }
  };

  /**
   * Switch fiscal period
   */
  const switchFiscalPeriod = async (
    fiscalPeriodId: number,
  ) => {
    try {
      setError(null);

      const selectedPeriod =
        allFiscalPeriods.find(
          (period) => period.id === fiscalPeriodId,
        );

      if (!selectedPeriod) {
        throw new Error('Fiscal period not found');
      }

      if (
        selectedPeriod.status === 'CLOSED' ||
        selectedPeriod.locked
      ) {
        throw new Error(
          'Cannot switch to a closed or locked fiscal period',
        );
      }

      await fiscalPeriodAPI.switchFiscalPeriod(
        fiscalPeriodId,
      );

      setCurrentFiscalPeriod(selectedPeriod);

      localStorage.setItem(
        'current_fiscal_period_id',
        String(fiscalPeriodId),
      );
    } catch (err) {
      console.error(
        'Error switching fiscal period:',
        err,
      );

      setError(
        err instanceof Error
          ? err.message
          : 'Failed to switch fiscal period',
      );

      throw err;
    }
  };

  const refreshFiscalPeriod = async () => {
    await fetchCurrentFiscalPeriod();
  };

  /**
   * Helper for API query parameters
   */
  const getFiscalPeriodParam = (): string => {
    if (!currentFiscalPeriod?.id) {
      return '';
    }

    return `fiscal_period_id=${currentFiscalPeriod.id}`;
  };

  useEffect(() => {
    if (!isAuthReady) return;

    if (!user) {
      setCurrentFiscalPeriod(null);
      setAllFiscalPeriods([]);
      localStorage.removeItem('current_fiscal_period_id');
      setLoading(false);
      setError(null);
      return;
    }

    void fetchCurrentFiscalPeriod();
  }, [isAuthReady, user?.id]);

  return (
    <FiscalPeriodContext.Provider
      value={{
        currentFiscalPeriod,
        allFiscalPeriods,
        loading,
        error,
        switchFiscalPeriod,
        refreshFiscalPeriod,
        getFiscalPeriodParam,
      }}
    >
      {children}
    </FiscalPeriodContext.Provider>
  );
};

export const useFiscalPeriod = () => {
  const context = useContext(FiscalPeriodContext);

  if (!context) {
    throw new Error(
      'useFiscalPeriod must be used within FiscalPeriodProvider',
    );
  }

  return context;
};