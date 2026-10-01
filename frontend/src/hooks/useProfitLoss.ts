// frontend/src/hooks/useProfitLoss.ts
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchProfitLoss, type PLQueryParams } from '@/services/profitLossApi';

export const useProfitLoss = (params: { params?: PLQueryParams } | PLQueryParams = {}) => {
  const queryParams = 'params' in params ? params.params ?? {} : params;

  return useQuery({
    queryKey: ['profit-loss', queryParams],
    queryFn: () => fetchProfitLoss(queryParams),
    enabled: true,
  });
};

export const useProfitLossRefresh = () => {
  const queryClient = useQueryClient();

  return async () => {
    await queryClient.invalidateQueries({ queryKey: ['profit-loss'] });
  };
};