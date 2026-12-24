// frontend/src/features/cashier/credit-client-payments/creditClientPaymentApi.ts
//
// Everything the Credit Client Payment list / view / add pages need.
// Clients and their credit sales invoices come from the existing AR endpoints:
//   GET /ar/customers            -> clients (credit sales only, cash invoices excluded)
//   GET /ar/customers/:clientId  -> client + open credit sales invoices
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import type { CreditPaymentType, CustomerReceiptPayload } from '../api/cashierReceiptApi';

export const CREDIT_PAYMENT_BASE = '/cashier/credit-client-payments';

export type PaymentStatus = 'RECEIPT_CREATED' | 'RECEIPT_CONFIRMED' | 'RECEIPT_REVERSED' | string;

export interface CreditClientPaymentRow {
  receipt_id: number;
  receipt_no: string;
  receipt_date: string | null;
  client_id: number;
  client_name: string;
  receipt_amount: number;
  allocated_amount: number;
  unallocated_amount: number;
  receipt_mode: string;
  payment_type: CreditPaymentType | string;
  receipt_status: PaymentStatus;
  bank_name: string | null;
  bank_reference: string | null;
  cheque_number: string | null;
  created_by: string | null;
}

export interface CreditClientPaymentDetail extends CreditClientPaymentRow {
  cheque_date: string | null;
  remarks: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  ledger_account_id: number | null;
  ledger_code: string | null;
  ledger_name: string | null;
  cash_transaction_id: number | null;
  clearance_status: string | null;
  clearance_date: string | null;
  clearance_remarks: string | null;
  allocations: {
    invoice_state_id: number;
    invoice_no: string;
    invoice_date: string | null;
    allocated_amount: number;
  }[];
}

export interface CreditClientPaymentListParams {
  search: string;
  status: string | null;
  mode: string | null;
  paymentType: string | null;
  dateRange: [string, string] | null;
  page: number;
  limit: number;
}

export interface CreditClientOption {
  id: number;
  name: string;
  code: string;
  creditLimit: number;
  totalOutstanding: number;
  openInvoices: number;
}

export interface CreditSalesInvoice {
  /** sales_head.sales_inv_id (what the payment API expects as invoiceId) */
  id: number;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  /** SalesSync total_amount (sales_head.final_total). */
  finalAmount: number;
  netAmount: number;
  discountAmount: number;
  taxAmount: number;
  customerLedgerAmount: number;
  receivedAmount: number;
  creditNoteAmount: number;
  outstanding: number;
}

export interface CreditClientInfo {
  name: string;
  creditLimit: number;
  creditDays: number;
  outstanding: number;
  onAccount: number;
  advance: number;
}

export interface BankLedger {
  bank_id: number;
  bank_name: string;
  ledger_account_id: number;
  ledger_code?: string;
  ledger_name?: string;
  currency?: string;
  balance?: number;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// ── Queries ──────────────────────────────────────────────────────────────

export function useCreditClientPayments(p: CreditClientPaymentListParams) {
  return useQuery({
    queryKey: ['cashier', 'credit-client-payments', p],
    placeholderData: keepPreviousData,
    staleTime: 20_000,
    queryFn: async () => {
      const params: Record<string, string | number> = { page: p.page, limit: p.limit };
      if (p.search) params.search = p.search;
      if (p.status) params.status = p.status;
      if (p.mode) params.mode = p.mode;
      if (p.paymentType) params.paymentType = p.paymentType;
      if (p.dateRange) {
        params.fromDate = p.dateRange[0];
        params.toDate = p.dateRange[1];
      }
      const { data } = await api.get(CREDIT_PAYMENT_BASE, { params });
      return {
        rows: (data?.data ?? []) as CreditClientPaymentRow[],
        total: num(data?.total),
        summary: {
          count: num(data?.summary?.count),
          receiptTotal: num(data?.summary?.receipt_total),
          allocatedTotal: num(data?.summary?.allocated_total),
          unallocatedTotal: num(data?.summary?.unallocated_total),
        },
      };
    },
  });
}

export function useCreditClientPayment(id?: number) {
  return useQuery({
    queryKey: ['cashier', 'credit-client-payment', id],
    enabled: !!id,
    staleTime: 0,
    queryFn: async () => {
      const { data } = await api.get(`${CREDIT_PAYMENT_BASE}/${id}`);
      return (data?.data ?? data) as CreditClientPaymentDetail;
    },
  });
}

/** Clients that have credit sales invoices (GET /ar/customers). */
export function useCreditClients(search: string) {
  return useQuery({
    queryKey: ['ar', 'credit-clients', search],
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data } = await api.get('/ar/customers', {
        params: {
          status: 'all',
          sort_by: 'name',
          sort_order: 'asc',
          ...(search ? { search } : {}),
        },
      });
      return ((data?.data ?? []) as any[]).map(
        (c): CreditClientOption => ({
          id: Number(c.id),
          name: String(c.name ?? ''),
          code: String(c.code ?? String(c.id).padStart(6, '0')),
          creditLimit: num(c.creditLimit),
          totalOutstanding: num(c.totalOutstanding),
          openInvoices: num(c.openInvoices),
        }),
      );
    },
  });
}

/** All credit sales invoices for a client (GET /ar/credit-invoices). */
export function useClientCreditSalesInvoices(clientId?: number) {
  return useQuery({
    queryKey: ['ar', 'credit-invoices', clientId],
    enabled: !!clientId,
    staleTime: 0,
    queryFn: async () => {
      const { data } = await api.get('/ar/credit-invoices', {
        params: {
          clientId,
          page: 1,
          limit: 200,
        },
      });

      const rows = (data?.data ?? []) as any[];
      const summary = data?.summary ?? {};

      const invoices: CreditSalesInvoice[] = rows
        .map((i) => ({
          id: Number(i.invoiceId),
          invoiceNo: String(i.invoiceNo ?? ''),
          invoiceDate: String(i.invoiceDate ?? ''),
          dueDate: String(i.dueDate ?? i.invoiceDate ?? ''),
          finalAmount: num(i.invoiceAmount),
          netAmount: num(i.netAmount),
          discountAmount: num(i.discountAmount),
          taxAmount: num(i.taxAmount),
          customerLedgerAmount: num(i.customerLedgerAmount ?? i.invoiceAmount),
          receivedAmount: num(i.receivedAmount),
          creditNoteAmount: num(i.creditNoteAmount),
          outstanding: num(i.outstandingAmount),
        }))
        .filter((i) => i.id > 0 && i.outstanding > 0.01);

      return {
        invoices,
        summary: {
          totalCount: num(summary.totalCount),
          totalAmount: num(summary.totalAmount),
          receivedAmount: num(summary.receivedAmount),
          creditNoteAmount: num(summary.creditNoteAmount),
          outstandingAmount: num(summary.outstandingAmount),
        },
      };
    },
  });
}

/** Bank accounts mapped to a ledger (GET /ar/banks/mapped). */
export function useBankLedgers() {
  return useQuery({
    queryKey: ['cashier', 'bank-ledgers'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await api.get('/ar/banks/mapped');
      return (Array.isArray(data) ? data : (data?.data ?? [])) as BankLedger[];
    },
  });
}

// ── Mutation ─────────────────────────────────────────────────────────────

export function useCreateCreditClientPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CustomerReceiptPayload) => {
      const { data } = await api.post(CREDIT_PAYMENT_BASE, payload);
      return data as {
        success: boolean;
        message: string;
        data: { receipt_id: number; receipt_no: string };
      };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cashier'] });
      qc.invalidateQueries({ queryKey: ['ar'] });
    },
  });
}

// ── Labels ───────────────────────────────────────────────────────────────

export const statusLabel = (s: PaymentStatus) =>
  s === 'RECEIPT_CONFIRMED' ? 'Confirmed' : s === 'RECEIPT_REVERSED' ? 'Reversed' : 'Pending approval';

export const statusColor = (s: PaymentStatus) =>
  s === 'RECEIPT_CONFIRMED' ? 'green' : s === 'RECEIPT_REVERSED' ? 'red' : 'orange';

export const paymentTypeLabel = (t: string) =>
  t === 'AGAINST_INVOICE' ? 'Against invoice' : t === 'ADVANCE' ? 'Advance' : 'On account';

export const modeLabel = (m: string) =>
  String(m ?? '').replace(/^RECEIPTMODE\./i, '').replaceAll('_', ' ') || '—';