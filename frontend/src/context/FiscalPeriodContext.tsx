import React, { createContext, useContext, useEffect, useState } from 'react';

export interface FiscalPeriod {
  id: number;
  company_key: number;
  year: number;
  start_date: string;
  end_date: string;
  status: 'OPEN' | 'CLOSED';
  locked: boolean;
  period_name?: string;
}

export interface CompanyFiscalSettings {
  id: number;
  company_key: number;
  current_fiscal_period_id: number | null;
  fiscal_year_start_month: number;
  fiscal_year_end_month: number;
}

interface FiscalPeriodContextType {
  currentFiscalPeriod: FiscalPeriod | null;
  companyKey: number;
  allFiscalPeriods: FiscalPeriod[];
  loading: boolean;
  error: string | null;
  switchFiscalPeriod: (fiscalPeriodId: number) => Promise<void>;
  refreshFiscalPeriod: () => Promise<void>;
  getFiscalPeriodParam: () => string; // Helper to build query parameter
}

const FiscalPeriodContext = createContext<FiscalPeriodContextType | undefined>(undefined);

export const FiscalPeriodProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentFiscalPeriod, setCurrentFiscalPeriod] = useState<FiscalPeriod | null>(null);
  const [allFiscalPeriods, setAllFiscalPeriods] = useState<FiscalPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const companyKey = 1; // TODO: Get from auth context or company selector

  const fetchCurrentFiscalPeriod = async () => {
    try {
      setLoading(true);
      setError(null);
      const token = localStorage.getItem('jwt') || localStorage.getItem('token') || localStorage.getItem('access_token');

      // Always fetch all periods first
      const listRes = await fetch(
        `/api/v1/fiscal-period/list?company_key=${companyKey}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }
      );

      let allPeriods: FiscalPeriod[] = [];
      if (listRes.ok) {
        allPeriods = await listRes.json();
        setAllFiscalPeriods(allPeriods);
      }

      // Now fetch the current fiscal period
      const currentRes = await fetch(
        `/api/v1/fiscal-period/current?company_key=${companyKey}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }
      );

      if (currentRes.ok) {
        const currentData = await currentRes.json();
        
        // If current data is null or undefined, use first from list
        if (currentData) {
          setCurrentFiscalPeriod(currentData);
          localStorage.setItem('current_fiscal_period_id', currentData.id.toString());
        } else if (allPeriods.length > 0) {
          setCurrentFiscalPeriod(allPeriods[0]);
          localStorage.setItem('current_fiscal_period_id', allPeriods[0].id.toString());
        } else {
          setError('No fiscal periods available. Please create one in settings.');
        }
      } else {
        // If current endpoint fails, use first from list
        if (allPeriods.length > 0) {
          setCurrentFiscalPeriod(allPeriods[0]);
          localStorage.setItem('current_fiscal_period_id', allPeriods[0].id.toString());
        } else {
          setError('Failed to fetch fiscal periods');
        }
      }
    } catch (err) {
      console.error('Error fetching fiscal period:', err);
      setError(err instanceof Error ? err.message : 'Failed to load fiscal period');
    } finally {
      setLoading(false);
    }
  };

  const switchFiscalPeriod = async (fiscalPeriodId: number) => {
    try {
      setError(null);
      const token = localStorage.getItem('jwt') || localStorage.getItem('token') || localStorage.getItem('access_token');

      const response = await fetch(
        `/api/v1/fiscal-period/switch`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            company_key: companyKey,
            fiscal_period_id: fiscalPeriodId,
          }),
        }
      );

      if (!response.ok) {
        throw new Error('Failed to switch fiscal period');
      }

      // Immediately update localStorage for axios interceptor
      localStorage.setItem('current_fiscal_period_id', fiscalPeriodId.toString());

      await fetchCurrentFiscalPeriod();
    } catch (err) {
      console.error('Error switching fiscal period:', err);
      setError(err instanceof Error ? err.message : 'Failed to switch fiscal period');
      throw err;
    }
  };

  const refreshFiscalPeriod = async () => {
    await fetchCurrentFiscalPeriod();
  };

  const getFiscalPeriodParam = (): string => {
    if (!currentFiscalPeriod?.id) {
      return '';
    }
    return `fiscal_period_id=${currentFiscalPeriod.id}`;
  };

  useEffect(() => {
    fetchCurrentFiscalPeriod();
  }, []);

  return (
    <FiscalPeriodContext.Provider
      value={{
        currentFiscalPeriod,
        companyKey,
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
    throw new Error('useFiscalPeriod must be used within FiscalPeriodProvider');
  }
  return context;
};
