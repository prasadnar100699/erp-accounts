// frontend/src/hooks/useCashFlow.ts

import { useQuery, UseQueryResult } from '@tanstack/react-query';
import { fetchCashFlow, CashFlowQueryParams } from '@/services/cashFlowApi';
import { CFData } from '@/features/reports/CashFlowStatement';

export function useCashFlow(
  params: CashFlowQueryParams
): UseQueryResult<CFData, Error> {
  return useQuery<CFData, Error>({
    queryKey: ['cash-flow', params.from_date, params.to_date, params.company_id],
    queryFn: () => fetchCashFlow(params),
    enabled:
      Boolean(params.from_date) &&
      Boolean(params.to_date) &&
      Boolean(params.company_id),
    staleTime: 5 * 60 * 1000,   // 5 minutes
    retry: 2,
    refetchOnWindowFocus: false,
  });
}