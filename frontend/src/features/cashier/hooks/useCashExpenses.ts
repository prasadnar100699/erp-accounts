import { keepPreviousData, useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { mapApiRow } from './useCashVouchers';
import type { CashStatus, CashVoucherRow } from '../types/cashVoucher.types';
import type { CashReceiveSummary } from './useCashSalesReceives';

export interface CashExpenseParams {
  companyKey?: number;
  status: CashStatus | null;
  sourceType: 'EMPLOYEE_ADVANCE' | 'EMPLOYEE_CLAIM' | null;
  search: string;
  dateRange: [string, string] | null;
  page: number;
  pageSize: number;
}

export function useCashExpenses(p: CashExpenseParams) {
  return useQuery({
    queryKey: ['cashier', 'cash-expenses', p],
    staleTime: 20_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string | number> = { page: p.page, limit: p.pageSize };
      if (p.companyKey != null) params.companyKey = p.companyKey;
      if (p.status) params.status = p.status;
      if (p.sourceType) params.sourceType = p.sourceType;
      if (p.search) params.search = p.search;
      if (p.dateRange) {
        params.fromDate = p.dateRange[0];
        params.toDate = p.dateRange[1];
      }
      const { data } = await api.get('/cashier/cash-expenses', { params });
      return {
        rows: (data.data ?? []).map(mapApiRow) as CashVoucherRow[],
        total: Number(data.pagination?.total ?? 0),
        summary: (data.summary ?? null) as CashReceiveSummary | null,
      };
    },
  });
}