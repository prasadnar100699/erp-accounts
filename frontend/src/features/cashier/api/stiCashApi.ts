import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

export interface PendingSti {
  id: number;
  expenseNo: string;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  contactPerson: string;
  expenseAmount: number;
  expenseType: string;
  date: string;
  r2: string | null;
}

export interface MergePayPayload {
  expenseIds: number[];
  paymentDate: string;
  receiverName: string;
  narration?: string;
}

export interface StiPaymentGroup {
  id: number;
  groupNo: string;
  clientId: number | null;
  clientName: string;
  cashTransactionId: number;
  paymentDate: string;
  count: number;
  totalAmount: number;
  currency: string;
  receiverName: string;
  narration: string;
  paidByName: string;
  status: string;
  expenseNos: string;
}

export interface StiPaymentGroupItem {
  id: number;
  expenseNo: string;
  salesInvoiceNo: string;
  contactPerson: string;
  expenseType: string;
  amount: number;
}

export function usePendingStis(search: string, dateRange: [string, string]) {
  return useQuery({
    queryKey: ['cashier', 'sti-cash-pending', search, dateRange],
    staleTime: 20_000,
    queryFn: async (): Promise<PendingSti[]> => {
      const params: Record<string, string | number> = { page: 1, limit: 200 };
      if (search) params.search = search;
      params.fromDate = dateRange[0];
      params.toDate = dateRange[1];
      const { data } = await api.get('/cashier/si-expenses', { params });
      return (data.data ?? []).map((i: any) => ({
        id: Number(i.id),
        expenseNo: i.expenseNo ?? '',
        salesInvoiceNo: i.salesInvoiceNo ?? '',
        clientId: i.clientId != null ? Number(i.clientId) : null,
        clientName: i.clientName ?? '',
        contactPerson: i.contactPerson ?? '',
        expenseAmount: Number(i.expenseAmount ?? 0),
        expenseType: i.expenseType ?? '',
        date: i.paymentDate || i.createdAt || '',
        r2: i.r2 ?? null,
      }));
    },
  });
}

export function useMergePay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: MergePayPayload) => {
      const { data } = await api.post('/cashier/si-expenses/merge-confirm', p);
      return data.data as {
        cashTransactionId: number;
        groupNo: string;
        count: number;
        totalAmount: number;
        clientName: string;
      };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cashier'] }),
  });
}

export function useStiCashHistory(p: {
  search: string;
  fromDate?: string;
  toDate?: string;
  page: number;
  limit: number;
}) {
  return useQuery({
    queryKey: ['cashier', 'sti-cash-history', p],
    queryFn: async () => {
      const { data } = await api.get('/cashier/sti-cash/history', { params: p });
      return {
        rows: data.data as StiPaymentGroup[],
        total: Number(data.pagination?.total ?? 0),
      };
    },
  });
}

export function useStiCashHistoryItems(groupId: number) {
  return useQuery({
    queryKey: ['cashier', 'sti-cash-history-items', groupId],
    queryFn: async () => {
      const { data } = await api.get(`/cashier/sti-cash/history/${groupId}/items`);
      return data.data as StiPaymentGroupItem[];
    },
    enabled: groupId > 0,
  });
}