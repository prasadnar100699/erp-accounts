import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

const BASE = '/cashier/credit-note-refunds';

export interface CreditNoteRefundRow {
  id: number | null;
  refundId?: number | null;
  workflowInitialized?: boolean;
  requiresRefundSetup?: boolean;
  cashierPayee?: boolean;
  companyKey?: number | null;
  accountingPosted?: boolean;
  journalEntryId?: number | null;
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
  creditNoteAccountingLines?: Array<{ id?: number; accountId: number; accountCode?: string; accountName?: string; debit: number; credit: number; narration?: string }>;
  paymentAccountingLines?: Array<{ id?: number; accountId: number; accountCode?: string; accountName?: string; debit: number; credit: number; narration?: string }>;
  salesInvoiceDetails?: any;
  salesInvoiceVoucher?: any;
  salesInvoicePaymentVouchers?: any[];
  salesInvoicePaymentMode?: string | null;
  invoiceVoucherPosted?: boolean;
  canCreateVoucher?: boolean;
  invoicePostingMessage?: string | null;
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
      creditNoteId: number; paymentModeId: number; receiverName: string; narration?: string;
      ledgerAccountId?: number; bankId?: number; bankName?: string; referenceNo?: string; chequeNo?: string; chequeDate?: string;
    }) => {
      const { creditNoteId, ...body } = v;
      const { data } = await api.post(`${BASE}/source/${creditNoteId}/payment-voucher`, body);
      return data as {
        success: boolean;
        message: string;
        data: {
          paymentJournalEntryId: number;
          paymentVoucherNumber: string;
          posted?: boolean;
          status?: 'PENDING' | 'PAID';
          accountingPreview?: Array<{
            accountId: number;
            accountCode?: string | null;
            accountName?: string | null;
            debit: number;
            credit: number;
            narration?: string;
          }>;
        };
      };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cashier'] }),
  });
}
// Backward compatibility for older imports; new Cashier UI uses voucher creation.
export const usePayCreditNoteRefund = useCreateCreditNotePaymentVoucher;
export const usePayCreditNoteRefundCash = useCreateCreditNotePaymentVoucher;


/** Backend-calculated, read-only preview for the currently selected payment ledger. */
export function usePreviewCreditNotePaymentVoucher() {
  return useMutation({
    mutationFn: async (v: {
      creditNoteId: number; paymentModeId: number; receiverName: string; narration?: string;
      ledgerAccountId?: number; bankId?: number; bankName?: string; referenceNo?: string; chequeNo?: string; chequeDate?: string;
    }) => {
      const { creditNoteId, ...body } = v;
      const { data } = await api.post(`${BASE}/source/${creditNoteId}/payment-voucher/preview`, body);
      return data?.data ?? data;
    },
  });
}
