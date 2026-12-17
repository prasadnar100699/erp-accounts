import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import type {
  MarkPaidPayload,
  PaymentHistoryRecord,
  PaymentHistoryFilters,
  SIExpense,
  SIExpenseFilters,
} from '../types/cashier.types';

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

export async function downloadCashAttachment(
  documentKey: number,
  fileName: string,
): Promise<void> {
  const { data } = await api.get<Blob>(
    `/cashier/attachments/${documentKey}/download`,
    { responseType: 'blob' },
  );
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

interface ApiResponse<T> {
  data?: T[];
}

interface SiExpenseApiItem {
  id: string | number;
  expenseNo?: string;
  salesInvoiceNo?: string;
  clientName?: string;
  contactPerson?: string | null;
  expenseAmount?: number;
  expenseType?: string | null;
  status?: string | null;
  createdDate?: string | null;
  invoiceDate?: string | null;
  createdAt?: string | null;
  paymentDate?: string | null;
  paidByName?: string | null;
  receiptNo?: string | null;
  remarks?: string | null;
  r1?: string | null;
  r2?: string | null;
}

interface PaymentHistoryApiItem {
  id: number;
  sourceId: number;
  receiptNo: string;
  expenseNo: string;
  salesInvoice?: string;
  client: string;
  contactPerson?: string | null;
  amount: number;
  direction: 'IN' | 'OUT';
  expenseType?: string;
  sourceType?: string;
  paidDate: string;
  cashier: string;
  receiverName?: string;
  remarks?: string | null;
  paymentModeId?: number | null;
  paymentMode?: string | null;
  paymentModeCategory?: string | null;
  ledgerAccountId?: number | null;
  referenceNo?: string | null;
  instrumentDate?: string | null;
}

function mapStatus(status?: string | null): SIExpense['status'] {
  switch (status?.toUpperCase()) {
    case 'PAID':
      return 'Paid';
    case 'CANCELLED':
    case 'CANCELED':
      return 'Cancelled';
    default:
      return 'Pending';
  }
}

function mapSiExpense(item: SiExpenseApiItem, paid = false): SIExpense {
  return {
    id: Number(item.id),
    expenseNo: item.expenseNo ?? '',
    salesInvoice: item.salesInvoiceNo ?? '',
    client: item.clientName ?? '',
    contactPerson: item.contactPerson ?? '',
    expenseAmount: Number(item.expenseAmount ?? 0),
    expenseType: item.expenseType ?? '',
    status: paid ? 'Paid' : mapStatus(item.status),
    createdDate: item.createdAt ?? item.createdDate ?? item.invoiceDate ?? '',
    paymentDate: item.paymentDate ?? null,
    remarks: item.remarks ?? null,
    cashierName: item.paidByName ?? null,
    receiptNo: item.receiptNo ?? null,
    r1: item.r1 ?? null,
    r2: item.r2 ?? null,
  };
}

async function fetchSiExpenses(filters: Partial<SIExpenseFilters>): Promise<SIExpense[]> {
  const params: Record<string, string | number> = { page: 1, limit: 100 };
  if (filters.search) params.search = filters.search;
  if (filters.dateRange?.[0]) params.fromDate = filters.dateRange[0];
  if (filters.dateRange?.[1]) params.toDate = filters.dateRange[1];

  const wantPending = !filters.status || filters.status === 'All' || filters.status === 'Pending';
  const wantPaid = !filters.status || filters.status === 'All' || filters.status === 'Paid';
  const [pendingResponse, paidResponse] = await Promise.all([
    wantPending ? api.get<ApiResponse<SiExpenseApiItem>>('/cashier/si-expenses', { params }) : null,
    wantPaid ? api.get<ApiResponse<SiExpenseApiItem>>('/cashier/si-expenses/paid', { params }) : null,
  ]);

  const pending = pendingResponse?.data.data ?? [];
  const paid = paidResponse?.data.data ?? [];
  return [
    ...pending.map((item) => mapSiExpense(item)),
    ...paid.map((item) => mapSiExpense(item, true)),
  ];
}

async function fetchPaymentHistory(
  filters: Partial<PaymentHistoryFilters>,
): Promise<PaymentHistoryRecord[]> {
  const params: Record<string, string | number> = { page: 1, limit: 100 };
  if (filters.search) params.search = filters.search;
  if (filters.client) params.search = [params.search, filters.client].filter(Boolean).join(' ');
  if (filters.cashier) params.cashier = filters.cashier;
  if (filters.dateRange?.[0]) params.fromDate = filters.dateRange[0];
  if (filters.dateRange?.[1]) params.toDate = filters.dateRange[1];

  const { data } = await api.get<ApiResponse<PaymentHistoryApiItem>>(
    '/cashier/payment-history',
    { params },
  );

  return (data.data ?? []).map((item) => ({
    id: Number(item.id),
    sourceId: Number(item.sourceId),
    receiptNo: item.receiptNo,
    expenseNo: item.expenseNo,
    salesInvoice: item.salesInvoice || item.expenseType || '',
    client: item.client,
    contactPerson: item.contactPerson ?? '',
    amount: Number(item.amount ?? 0),
    direction: item.direction,
    expenseType: item.expenseType ?? item.sourceType ?? '',
    paidDate: item.paidDate,
    cashier: item.cashier,
    receiverName: item.receiverName ?? '',
    remarks: item.remarks ?? null,
    paymentModeId: item.paymentModeId ?? null,
    paymentMode: item.paymentMode ?? null,
    paymentModeCategory: item.paymentModeCategory ?? null,
    ledgerAccountId: item.ledgerAccountId ?? null,
    referenceNo: item.referenceNo ?? null,
    instrumentDate: item.instrumentDate ?? null,
  }));
}

async function markExpensePaid(payload: MarkPaidPayload) {
  return api.post(`/cashier/si-expenses/${payload.expenseId}/confirm`, {
    paymentDate: payload.paymentDate,
    receiverName: payload.receiverName,
    narration: payload.narration,
  });
}

export async function printCashPaymentVoucherPdf(cashTransactionId: number): Promise<void> {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Allow pop-ups to open the cash payment voucher');

  try {
    const { data } = await api.get<Blob>(
      `/cashier/cash-payments/${cashTransactionId}/voucher/pdf`,
      { responseType: 'blob' },
    );
    const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    let printStarted = false;
    const startPrint = () => {
      if (printStarted || printWindow.closed) return;
      printStarted = true;
      printWindow.focus();
      printWindow.print();
    };
    printWindow.addEventListener('load', startPrint, { once: true });
    printWindow.location.href = url;
    window.setTimeout(startPrint, 1500);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    printWindow.close();
    throw error;
  }
}

export function useSIExpenses(filters: Partial<SIExpenseFilters>) {
  return useQuery({
    queryKey: ['cashier', 'si-expenses', filters],
    queryFn: () => fetchSiExpenses(filters),
    staleTime: 30_000,
  });
}

export function usePaymentHistory(filters: Partial<PaymentHistoryFilters>) {
  return useQuery({
    queryKey: ['cashier', 'payment-history', filters],
    queryFn: () => fetchPaymentHistory(filters),
    staleTime: 30_000,
  });
}

export function useMarkExpensePaid() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markExpensePaid,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cashier'] }),
  });
}

export async function receiveCashSalesInvoice({ invoiceId, ...body }: ReceiveCashInvoicePayload) {
  const { data } = await api.post(`/cashier/cash-sales-receives/${invoiceId}/receive`, body);
  return data;
}

export async function confirmEmployeeCashPayment(payload: {
  kind: 'advance' | 'claim';
  recordId: number;
  paymentDate: string;
  receiverName: string;
  narration?: string;
}) {
  const { kind, recordId, ...body } = payload;
  const { data } = await api.post(`/cashier/employee-expenses/${kind}/${recordId}/confirm`, body);
  return data;
}

export async function printCashSalesReceiveVoucherPdf(cashTransactionId: number): Promise<void> {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Allow pop-ups to open the cash receipt voucher');

  try {
    const { data } = await api.get<Blob>(
      `/cashier/cash-sales-receives/${cashTransactionId}/voucher/pdf`,
      { responseType: 'blob' },
    );
    const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    let printStarted = false;
    const startPrint = () => {
      if (printStarted || printWindow.closed) return;
      printStarted = true;
      printWindow.focus();
      printWindow.print();
    };
    printWindow.addEventListener('load', startPrint, { once: true });
    printWindow.location.href = url;
    window.setTimeout(startPrint, 1500);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    printWindow.close();
    throw error;
  }
}
