import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

export function useCompanyCurrency() {
  const { user } = useAuth();
  const companyKey = user?.company?.company_key;

  const { data } = useQuery({
    queryKey: ['company-default-currency', companyKey],
    queryFn: async () =>
      (await api.get('/company/default-currency', {
        params: { company_key: companyKey },
      })).data,
    enabled: !!companyKey,
    staleTime: 60 * 60 * 1000,
  });

  return {
    currency: (data?.currency_code as string) ?? '',
    symbol: (data?.symbol as string) ?? '',
  };
}