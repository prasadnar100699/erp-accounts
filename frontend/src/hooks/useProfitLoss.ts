// frontend/src/hooks/useProfitLoss.ts
import { useQuery } from '@tanstack/react-query';
import { getProfitLoss } from '@/services/profitLossApi';

export const useProfitLoss = (params: any) => {

  return useQuery({
    queryKey: ['profit-loss', params],
    queryFn: () => getProfitLoss(params),
    enabled: !!params.company_id
  });

};