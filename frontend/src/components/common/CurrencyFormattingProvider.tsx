import React, { useEffect, useState } from 'react';
import { Alert, Spin } from 'antd';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useCompanyCurrency } from '@/hooks/useCompanyCurrency';
import { setCurrencyFormattingData, type CurrencyMasterEntry } from '@/lib/currencyFormatting';

interface CurrencyMasterResponse {
  data?: CurrencyMasterEntry[];
}

export const CurrencyFormattingProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const {
    currency,
    isLoading: isDefaultCurrencyLoading,
    isError: isDefaultCurrencyError,
    refetch: refetchDefaultCurrency,
  } =
    useCompanyCurrency();
  const [isConfigured, setIsConfigured] = useState(false);
  const {
    data: currencies = [],
    isLoading: areCurrenciesLoading,
    isError: areCurrenciesError,
    refetch,
  } = useQuery({
    queryKey: ['currency-master'],
    queryFn: async () => {
      const response = await api.get<CurrencyMasterResponse | CurrencyMasterEntry[]>(
        '/accounting/currencies',
      );
      const result = response.data;
      return Array.isArray(result) ? result : result.data ?? [];
    },
    staleTime: 60 * 60 * 1000,
  });

  useEffect(() => {
    if (currency && currencies.length > 0) {
      setCurrencyFormattingData(currencies, currency);
      setIsConfigured(true);
    }
  }, [currencies, currency]);

  if (isDefaultCurrencyLoading || areCurrenciesLoading) {
    return <div className="flex min-h-screen items-center justify-center"><Spin size="large" /></div>;
  }

  if (isDefaultCurrencyError || areCurrenciesError || !currency || currencies.length === 0) {
    return (
      <div className="p-6">
        <Alert
          type="error"
          showIcon
          message="Currency settings are unavailable"
          description="The currency master or company default currency could not be loaded. Please try again."
          action={
            <button
              type="button"
              onClick={() => {
                void refetchDefaultCurrency();
                void refetch();
              }}
            >
              Retry
            </button>
          }
        />
      </div>
    );
  }

  if (!isConfigured) {
    return <div className="flex min-h-screen items-center justify-center"><Spin size="large" /></div>;
  }

  return <>{children}</>;
};
