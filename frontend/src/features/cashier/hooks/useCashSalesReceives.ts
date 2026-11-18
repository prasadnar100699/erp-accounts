import { keepPreviousData, useQuery } from '@tanstack/react-query'; // v4: use `keepPreviousData: true` option instead
import api from '@/lib/api';
import { mapApiRow } from './useCashVouchers';
import type { CashStatus, CashVoucherRow } from '../types/cashVoucher.types';

export interface CashReceiveParams {
  companyKey?: number;
  departmentIds: number[];
  clientIds: number[];
  status: CashStatus | null;
  search: string;
  dateRange: [string, string] | null;
  page: number;
  pageSize: number;
}

export interface CashReceiveSummary {
  totalCount: number;
  totalAmount: number;
  receivedCount: number;
  receivedAmount: number;
  pendingCount: number;
  pendingAmount: number;
}

export interface CashReceiveFilterOptions {
  departments: { id: number; name: string; count: number }[];
  clients: { id: number; name: string; count: number }[];
  statuses: { value: CashStatus; label: string }[];
}

export function useCashSalesReceives(p: CashReceiveParams, enabled = true) {
  return useQuery({
    queryKey: ['cashier', 'cash-sales-receives', p],
    enabled,
    staleTime: 20_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string | number> = { page: p.page, limit: p.pageSize };
      if (p.companyKey != null) params.companyKey = p.companyKey;
      if (p.departmentIds.length) params.departmentIds = p.departmentIds.join(',');
      if (p.clientIds.length) params.clientIds = p.clientIds.join(',');
      if (p.status) params.status = p.status;
      if (p.search) params.search = p.search;
      if (p.dateRange) {
        params.fromDate = p.dateRange[0];
        params.toDate = p.dateRange[1];
      }
      const { data } = await api.get('/cashier/cash-sales-receives', { params });
      return {
        rows: (data.data ?? []).map(mapApiRow) as CashVoucherRow[],
        total: Number(data.pagination?.total ?? 0),
        summary: (data.summary ?? null) as CashReceiveSummary | null,
      };
    },
  });
}

export function useCashSalesReceiveFilters(companyKey?: number) {
  return useQuery({
    queryKey: ['cashier', 'cash-sales-receive-filters', companyKey],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await api.get('/cashier/cash-sales-receives/filters', {
        params: companyKey != null ? { companyKey } : {},
      });
      return data.data as CashReceiveFilterOptions;
    },
  });
}