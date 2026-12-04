import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

export type StiCashPaymentStatus = 'PENDING' | 'PAID' | 'CANCELLED';

export interface StiCashInvoice {
  id: number;
  expenseNo: string;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  contactPerson: string;
  groupAmount: number;
  groupJvTotal: number;
  jvCount: number;
  paymentStatus: StiCashPaymentStatus;
  paymentDate: string | null;
  paidAt: string | null;
  paidByName: string | null;
  expenseType: string;
}

export function useStiInvoicesForPayment(
  search: string,
  dateRange: [string, string],
  status: StiCashPaymentStatus | 'ALL',
) {
  return useQuery({
    queryKey: ['cashier', 'sti-invoices-for-payment', search, dateRange, status],
    staleTime: 15_000,
    queryFn: async (): Promise<StiCashInvoice[]> => {
      const params: Record<string, string | number> = {
        page: 1,
        limit: 200,
        fromDate: dateRange[0],
        toDate: dateRange[1],
      };
      if (search) params.search = search;
      if (status !== 'ALL') params.status = status;
      const { data } = await api.get('/cashier/sti-cash/eligible-invoices', { params });
      return (data.data ?? []).map((row: any) => ({
        id: Number(row.expenseId ?? row.id),
        expenseNo: row.expenseNo ?? '',
        salesInvoiceNo: row.salesInvoiceNo ?? '',
        clientId: row.clientId != null ? Number(row.clientId) : null,
        clientName: row.clientName ?? '',
        contactPerson: row.contactPersonName ?? row.contactPerson ?? '',
        groupAmount: Number(row.groupAmount ?? row.expenseAmount ?? 0),
        groupJvTotal: Number(row.allocatedAmount ?? 0),
        jvCount: Number(row.jvCount ?? 0),
        paymentStatus: String(row.paymentStatus ?? 'PENDING').toUpperCase() as StiCashPaymentStatus,
        paymentDate: row.paymentDate ?? null,
        paidAt: row.paidAt ?? null,
        paidByName: row.paidByName ?? null,
        expenseType: row.expenseType ?? '',
      }));
    },
  });
}

export function useMarkStiInvoicePaid() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { expenseId: number; paymentDate: string }) => {
      const { expenseId, paymentDate } = payload;
      const { data } = await api.post(
        `/cashier/sti-cash/${expenseId}/mark-paid`,
        { paymentDate },
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cashier', 'sti-invoices-for-payment'] });
      queryClient.invalidateQueries({ queryKey: ['expense'] });
    },
  });
}
