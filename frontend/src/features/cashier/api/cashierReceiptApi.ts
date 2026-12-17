import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

export type ClientKind = 'CASH' | 'CREDIT';
export type CreditPaymentType = 'AGAINST_INVOICE' | 'ON_ACCOUNT' | 'ADVANCE';
export type ReceiptModeCategory = 'CASH' | 'BANK' | 'CHEQUE' | 'WALLET';

export interface ReceiptMode {
  id: number;
  code: string;
  name: string;
  category: ReceiptModeCategory;
  autoPost: boolean;
  allowCashClient: boolean;
  allowCreditClient: boolean;
  showInCashier: boolean;
  ledgerAccountId: number | null;
}

/** Active accounting payment modes from GET /payment-modes (not the Cashier-filtered list). */
export interface AccountingPaymentMode {
  id: number;
  name: string;
  code?: string | null;
  category: ReceiptModeCategory;
  ledger_account_id?: number | null;
  ledger_account?: { id: number; code: string; name: string; full_name: string } | null;
  is_active: boolean;
  show_in_cashier: boolean;
}

export interface MappedBank {
  bank_id: number;
  bank_name: string;
  ledger_account_id: number;
  ledger_code?: string;
  ledger_name?: string;
  currency?: string;
  balance?: number;
}

export interface CashLedger {
  ledger_account_id: number;
  ledger_code: string;
  ledger_name: string;
  currency?: string;
  balance?: number;
  is_default?: boolean;
}

export interface OpenInvoice {
  id: number;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  outstanding: number;
}

export interface CustomerReceiptPayload {
  clientId: number;
  paymentModeId: number;
  amount: number;
  receiptDate: string;
  receivedFrom: string;
  paymentType: CreditPaymentType;
  allocations?: { invoiceId: number; amount: number }[];
  companyKey?: number;
  bankId?: number;
  ledgerAccountId?: number;
  referenceNo?: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: string;
  narration?: string;
}

export interface ReceiveCashInvoicePayload {
  invoiceId: number;
  receiptDate: string;
  receivedFrom: string;
  paymentModeId: number;
  narration?: string;
  bankId?: number;
  ledgerAccountId?: number;
  referenceNo?: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: string;
}

interface CustomerDetailResponse {
  debtor?: {
    name?: string;
    credit_limit?: number;
    credit_days?: number;
    outstanding?: number;
    outstanding_amount?: number;
  };
  invoices?: {
    invoice_state_id?: number;
    id?: number;
    sales_inv_id?: number;
    sales_inv_no?: string;
    invoice_no?: string;
    invoice_date?: string;
    due_date?: string;
    outstanding_amount?: number;
  }[];
}

const unwrap = <T,>(data: { data?: T } | T): T =>
  data && typeof data === 'object' && 'data' in data
    ? (data as { data: T }).data
    : (data as T);

export function useReceiptModes(clientKind: ClientKind) {
  return useQuery({
    queryKey: ['cashier', 'receipt-modes', clientKind],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await api.get('/cashier/payment-modes', { params: { clientKind } });
      return (unwrap(data) as ReceiptMode[]).map((m) => ({
        ...m,
        category: resolveModeCategory(m),
      }));
    },
  });
}

/** Payment modes enabled for refunds/payouts; receipt-side client-kind restrictions do not apply. */
/** Uses the canonical Payment Mode API and its configured category/ledger mapping. */
export function useAccountingPaymentModes() {
  return useQuery({
    queryKey: ['accounting', 'payment-modes'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await api.get('/payment-modes');
      const rows = (unwrap(data) as AccountingPaymentMode[]) ?? [];
      return rows.filter((mode) => mode.is_active !== false);
    },
  });
}

export function useRefundPaymentModes() {
  return useQuery({
    queryKey: ['cashier', 'refund-payment-modes'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await api.get('/cashier/payment-modes');
      return (unwrap(data) as ReceiptMode[]).map((m) => ({
        ...m,
        category: resolveModeCategory(m),
      }));
    },
  });
}

export function useMappedBanks() {
  return useQuery({
    queryKey: ['ar', 'mapped-banks'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await api.get('/ar/banks/mapped');
      return unwrap(data) as MappedBank[];
    },
  });
}

export function useCashLedgers() {
  return useQuery({
    queryKey: ['ar', 'cash-ledgers'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await api.get('/ar/cash-ledgers');
      return unwrap(data) as CashLedger[];
    },
  });
}

export function useCustomerOpenInvoices(clientId?: number) {
  return useQuery({
    queryKey: ['ar', 'customer-open-invoices', clientId],
    enabled: !!clientId,
    staleTime: 0,
    queryFn: async () => {
      const { data } = await api.get(`/ar/customers/${clientId}`);
      const body = unwrap(data) as CustomerDetailResponse;
      const debtor = body?.debtor ?? {};
      return {
        info: {
          name: debtor.name ?? '',
          creditLimit: Number(debtor.credit_limit ?? 0),
          creditDays: Number(debtor.credit_days ?? 0),
          outstanding: Number(debtor.outstanding ?? debtor.outstanding_amount ?? 0),
        },
        invoices: (body?.invoices ?? [])
          .filter((invoice) => Number(invoice.outstanding_amount ?? 0) > 0.01)
          .map(
            (invoice): OpenInvoice => ({
              id: Number(invoice.invoice_state_id ?? invoice.id ?? invoice.sales_inv_id),
              invoiceNo: String(invoice.sales_inv_no ?? invoice.invoice_no ?? 'N/A'),
              invoiceDate: String(invoice.invoice_date ?? '').split('T')[0],
              dueDate: String(invoice.due_date ?? invoice.invoice_date ?? '').split('T')[0],
              outstanding: Number(invoice.outstanding_amount ?? 0),
            }),
          ),
      };
    },
  });
}

export function useReceiveCashInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ invoiceId, ...payload }: ReceiveCashInvoicePayload) => {
      const { data } = await api.post(
        `/cashier/cash-sales-receives/${invoiceId}/receive`,
        payload,
      );
      return data as {
        success: boolean;
        message: string;
        data?: { cashTransactionId?: number | null };
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cashier'] });
      queryClient.invalidateQueries({ queryKey: ['ar'] });
    },
  });
}

export function useReceiveCustomerPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CustomerReceiptPayload) => {
      const { data } = await api.post('/cashier/customer-receipts', payload);
      return data as {
        success: boolean;
        message: string;
        data?: { cash_transaction_id?: number | null };
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cashier'] });
      queryClient.invalidateQueries({ queryKey: ['ar'] });
    },
  });
}

export function resolveModeCategory(m: {
  code?: string; name?: string; category?: string | null;
}): ReceiptModeCategory {
  const code = String(m.code ?? '').trim().toUpperCase();
  const name = String(m.name ?? '').trim().toLowerCase();
  const cat = String(m.category ?? '').trim().toUpperCase();
  const text = `${code} ${name}`.toLowerCase();

  if (cat === 'CASH' || code === 'CASH' || name === 'cash') return 'CASH';
  if (cat === 'CHEQUE' || /cheque|check|chq/.test(text)) return 'CHEQUE';
  if (cat === 'WALLET' || /wallet|mplus|upi/.test(text)) return 'WALLET';
  return 'BANK';
}