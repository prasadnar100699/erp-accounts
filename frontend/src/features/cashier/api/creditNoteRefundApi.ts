import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

const BASE = '/cashier/credit-note-refunds';

export interface CreditNoteRefundRow {
  id: number;
  creditNoteId: number;
  creditNoteNo: string;
  creditNoteDate: string;
  salesInvoiceId: number | null;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  amount: number;
  paymentMode: string;
  modeCategory: string;
  status: 'PENDING' | 'PAID';
  receiverName: string | null;
  paidByName: string | null;
  paidAt: string | null;
  cashTransactionId: number | null;
  voucherNumber: string | null;
  paymentVoucherNumber?: string | null;
  paymentJournalEntryId?: number | null;
}

export interface RefundSummary {
  totalCount: number; totalAmount: number;
  paidCount: number; paidAmount: number;
  pendingCount: number; pendingAmount: number;
}

export function useCreditNoteRefunds(p: {
  search: string; status: 'PENDING' | 'PAID' | null; fromDate: string; toDate: string;
  companyKey?: number; page: number; limit: number;
}) {
  return useQuery({
    queryKey: ['cashier', 'credit-note-refunds', p],
    placeholderData: keepPreviousData,
    staleTime: 20_000,
    queryFn: async () => {
      const params: Record<string, string | number> = {
        page: p.page, limit: p.limit, fromDate: p.fromDate, toDate: p.toDate,
      };
      if (p.search) params.search = p.search;
      if (p.status) params.status = p.status;
      if (p.companyKey != null) params.companyKey = p.companyKey;
      const { data } = await api.get(BASE, { params });
      return {
        rows: (data.data ?? []) as CreditNoteRefundRow[],
        total: Number(data.pagination?.total ?? 0),
        summary: data.summary as RefundSummary,
      };
    },
  });
}

export function useCreateCreditNotePaymentVoucher() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      id: number; paymentModeId: number; receiverName: string; narration?: string;
      ledgerAccountId?: number; bankId?: number; bankName?: string; referenceNo?: string; chequeNo?: string; chequeDate?: string;
    }) => {
      const { id, ...body } = v;
      const { data } = await api.post(`${BASE}/${id}/payment-voucher`, body);
      return data as { success: boolean; message: string; data: { paymentJournalEntryId: number; paymentVoucherNumber: string } };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cashier'] }),
  });
}
// Backward compatibility for older imports; new Cashier UI uses voucher creation.
export const usePayCreditNoteRefund = useCreateCreditNotePaymentVoucher;
export const usePayCreditNoteRefundCash = useCreateCreditNotePaymentVoucher;
