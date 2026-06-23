// frontend/src/hooks/useTrialBalance.ts
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchTrialBalance, TBQueryParams, TBResponse } from '@/services/trialBalanceApi';

// ─── Query key factory ────────────────────────────────────────────────────────

export const trialBalanceKeys = {
  all:    ['trial-balance'] as const,
  list:   (params: TBQueryParams) => ['trial-balance', params] as const,
};

// ─── Hook ─────────────────────────────────────────────────────────────────────

export interface UseTrialBalanceOptions {
  params: TBQueryParams;
  enabled?: boolean;
}

export function useTrialBalance({ params, enabled = true }: UseTrialBalanceOptions) {
  return useQuery<TBResponse, Error>({
    queryKey: trialBalanceKeys.list(params),
    queryFn:  () => fetchTrialBalance(params),
    enabled,
    staleTime:          2 * 60 * 1000,   // 2 minutes — accounting data changes infrequently
    gcTime:             5 * 60 * 1000,   // 5 minutes cache retention
    retry:              2,
    retryDelay:         (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
    refetchOnWindowFocus: false,          // avoid surprise refetches while accountant is reviewing
  });
}

// ─── Invalidation helper ──────────────────────────────────────────────────────

export function useTrialBalanceRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: trialBalanceKeys.all });
}