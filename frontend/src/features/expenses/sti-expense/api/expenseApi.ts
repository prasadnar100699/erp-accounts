// src/features/expenses/sti-expense/api/expenseApi.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { todayYmd } from '@/lib/dateFormat';
import type { SIExpense, SIExpenseDetail, ExpenseFilters, ExpenseStatistics, PaymentStatus } from '../types/expense.types';

// ── Response shape from GET /cashier/si-expenses/paid ────────────────────

interface PaidExpenseApiItem {
  id: string | number;
  expenseNo: string;
  salesInvoiceNo: string | null;
  clientId: string | number | null;
  clientName: string | null;
  contactPerson: string | null;
  expenseAmount: number | string;
  expenseType: string | null;

  // legacy single status (still present for backward compatibility)
  status: string;

  // new fields from the updated backend
  paymentStatus?: string | null;
  accountingStatus?: string | null;
  paymentDate?: string | null;
  paidByName?: string | null;
  receiptNo?: string | null;
  remarks?: string | null;
  createdAt?: string | null;
  createdDate?: string | null;   // old alias, keep for safety
  invoiceDate?: string | null;   // old alias
  postedAmount?: number | string | null;
  remainingAmount?: number | string | null;
  voucherNumber?: string | null;
  journalEntryId?: number | string | null;
  r1?: string | null;
  r2?: string | null;
}

interface ExpenseDetailApiResponse {
  success: boolean;
  message: string;
  data: {
    id: number;
    expenseId: number;
    expenseNo: string;
    salesInvoiceId: number | null;
    salesInvoiceNo: string;
    clientId: number | null;
    clientName: string;
    contactPersonId: number | null;
    contactPersonName: string;
    expenseAmount: number;
    postedAmount: number;
    remainingAmount: number;
    expenseType: string;
    expenseStatus: string;
    paymentDate: string;
    remarks: string | null;
    r1: string | null;
    r2: string | null;
    journalEntryId: number | null;
    voucherNumber: string | null;
    accountingStatus: string;
    postedBy: number | null;
    postedByName: string | null;
    postedAt: string | null;
    accountingNarration: string | null;
    receiptNo: string | null;
    paidBy: number | null;
    paidByName: string | null;
    paymentStatus: string;
    sourceSystem: string;
    createdAt: string;
    updatedAt: string;
    auditEntries: Array<{
      id: number;
      journalEntryId: number;
      voucherNumber: string;
      voucherDate: string;
      fiscalPeriodId: number;
      bookedAmount: number;
      remainingAmount: number;
      totalDebit: number;
      totalCredit: number;
      narration: string | null;
      entryStatus: string;
      accountingStatus: string;
      postedBy: number | null;
      postedByName: string | null;
      receivedByName: string | null;   // ← new
      ledgerName: string | null;       // ← new
      remarks: string | null;
      createdAt: string;
    }>;
  };
}

function mapPaymentStatus(raw: string | null | undefined): PaymentStatus {
  if (!raw) return 'PENDING';
  const s = raw.toUpperCase();
  if (s === 'PAID') return 'PAID';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'CANCELLED';
  return 'PENDING';
}

function mapAccountingStatus(
  raw: string | null | undefined,
): SIExpense['accountingStatus'] {
  if (!raw) return 'PENDING';
  const s = raw.toUpperCase();
  if (s === 'POSTED') return 'POSTED';
  if (s === 'PARTIAL') return 'PARTIAL' as any; // extend the type below
  return 'PENDING';
}

function mapExpense(item: PaidExpenseApiItem): SIExpense {
  const expenseAmount = Number(item.expenseAmount ?? 0);
  const postedAmount = Number(item.postedAmount ?? 0);
  const remainingAmount =
    item.remainingAmount != null
      ? Number(item.remainingAmount)
      : Math.max(expenseAmount - postedAmount, 0);

  return {
    id: Number(item.id),
    expenseId: Number(item.id),
    expenseNo: item.expenseNo ?? '',
    salesInvoiceId: null,
    salesInvoiceNo: item.salesInvoiceNo ?? '',
    clientId: item.clientId != null ? Number(item.clientId) : null,
    clientName: item.clientName ?? '',
    contactPerson: item.contactPerson ?? '',
    expenseAmount,
    postedAmount,
    remainingAmount,
    expenseType: item.expenseType ?? '',
    expenseStatus: item.status ?? '',

    paymentDate: item.paymentDate ?? item.invoiceDate ?? null,
    remarks: item.remarks ?? item.r1 ?? null,
    receiptNo: item.receiptNo ?? null,
    paidBy: 0,
    paidByName: item.paidByName ?? '',
    paymentStatus: mapPaymentStatus(item.paymentStatus ?? item.status),
    sourceSystem: 'SALES',
    createdAt: item.createdAt ?? item.createdDate ?? '',
    updatedAt: item.createdAt ?? item.createdDate ?? '',
    r1: item.r1 ?? null,
    r2: item.r2 ?? null,

    accountingStatus: mapAccountingStatus(item.accountingStatus ?? item.status),
    journalEntryId:
      item.journalEntryId != null ? Number(item.journalEntryId) : null,
    voucherNumber: item.voucherNumber ?? null,
  };
}

// ── API calls ────────────────────────────────────────────────────────────

async function fetchExpenses(
  filters: Partial<ExpenseFilters>,
): Promise<SIExpense[]> {
  const params: Record<string, string | number> = {
    page: 1,
    limit: 100,
  };

  if (filters.search) params.search = filters.search;
  if (filters.client) params.clientId = filters.client;
  if (filters.dateRange?.[0]) params.fromDate = filters.dateRange[0];
  if (filters.dateRange?.[1]) params.toDate = filters.dateRange[1];

  const { data } = await api.get<{ data?: PaidExpenseApiItem[] }>(
    '/accounting/sti/single-paid',
    { params },
  );

  return (data.data ?? []).map(mapExpense);
}

async function fetchStatistics(): Promise<ExpenseStatistics> {
  const expenses = await fetchExpenses({});
  const today = todayYmd();

  return {
    confirmedPayments: expenses.filter((e) => e.paymentStatus === 'PAID')
      .length,
    todaysExpenses: expenses.filter(
      (e) => e.createdAt?.slice(0, 10) === today,
    ).length,
    totalExpenseAmount: expenses.reduce((sum, e) => sum + e.expenseAmount, 0),
    // Only PAID expenses that have not yet been posted to GL
    pendingAccounting: expenses.filter(
      (e) => e.paymentStatus === 'PAID' && e.accountingStatus !== 'POSTED',
    ).length,
  };
}

// ── Hooks ────────────────────────────────────────────────────────────────

export function useSTIExpenses(filters: Partial<ExpenseFilters>) {
  return useQuery({
    queryKey: ['expense', 'si-expenses', 'paid', filters],
    queryFn: () => fetchExpenses(filters),
    staleTime: 0,                    // ← was 30 * 1000
    refetchOnMount: 'always',        // ← force network on every mount
    refetchOnWindowFocus: true,
  });
}

export function useExpenseStatistics() {
  return useQuery({
    queryKey: ['expense', 'statistics'],
    queryFn: fetchStatistics,
    staleTime: 0,                    // ← was 30 * 1000
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

export function useRefreshExpenses() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['expense'] });
}

export const expenseLookups = {
  clients: [] as string[],
};

export interface BookExpenseRequest {
  voucher_date: string;
  fiscal_period_id: number;
  narration: string;
  received_by_name?: string;
  lines: {
    account_id: number;
    debit: number;
    credit: number;
    narration?: string;
  }[];
}

export interface BookExpenseResponse {
  success: boolean;
  message: string;
  data: {
    expense_id: number;
    journal_id: number;
    voucher_number: string;
    status: string;
  };
}

export interface MergedStiGroupDetail {
  id: number;
  groupNo: string;
  clientId: number | null;
  clientName: string;
  cashTransactionId: number | null;
  receiptNo: string;
  paymentDate: string;
  count: number;
  totalAmount: number;
  postedAmount: number;
  remainingAmount: number;
  currency: string;
  receiverName: string | null;
  narration: string;
  paidByName: string | null;
  status: string;
  sourceType?: 'LEGACY' | 'CASHIER';
  paymentStatus?: string;
  paymentVoucherNumber?: string | null;
  voucherJournalId?: number | null;
  voucherPostedAt?: string | null;
  voucherPostedByName?: string | null;
  accountingStatus: 'PENDING' | 'PARTIAL' | 'POSTED';
  voucherNumber: string | null;
  postedByName: string | null;
  postedAt: string | null;
  createdAt: string | null;
  items: Array<{
    id: number;
    expenseId: number;
    expenseNo: string;
    salesInvoiceNo: string;
    contactPerson: string;
    expenseType: string;
    amount: number;
    originalAmount?: number | null;
    r1: string | null;
    r2: string | null;
    remarks: string | null;
  }>;
  auditEntries: Array<{
    id: number;
    groupId: number;
    journalEntryId: number;
    voucherNumber: string;
    voucherDate: string;
    fiscalPeriodId: number;
    bookedAmount: number;
    narration: string | null;
    entryStatus: string;
    postedBy: number | null;
    postedByName: string | null;
    createdAt: string;
  }>;
}

export async function bookExpense(
  expenseId: number,
  payload: BookExpenseRequest,
) {
  const { data } = await api.post<BookExpenseResponse>(
    `/accounting/sti/${expenseId}/book`,
    payload,
  );

  return data;
}

export interface MergedStiGroup {
  id: number;
  groupNo: string;
  clientName: string;
  cashTransactionId: number | null;
  paymentDate: string;
  status: string;
  count: number;
  totalAmount: number;
  postedAmount: number;
  remainingAmount: number;
  receiverName: string | null;
  paidByName: string | null;
  expenseNos: string;
  narration?: string;
  accountingStatus: 'PENDING' | 'PARTIAL' | 'POSTED';
  paymentPosted?: boolean;
  paymentStatus?: string | null;
  paymentVoucherNumber?: string | null;
  voucherJournalId?: number | null;
  voucherPostedAt?: string | null;
  voucherPostedByName?: string | null;
  sourceType?: 'LEGACY' | 'CASHIER';
}

export function useMergedStiGroups(p: {
  search: string;
  fromDate?: string;
  toDate?: string;
}) {
  return useQuery({
    queryKey: ['expense', 'sti-merged', p],
    staleTime: 0,
    queryFn: async () => {
      const { data } = await api.get('/accounting/sti/groups', {
        params: { ...p, page: 1, limit: 100 },
      });
      return (data.data ?? []).map((r: any) => {
        const totalAmount = Number(r.totalAmount ?? 0);
        const remainingAmount = Number(r.remainingAmount ?? 0);
        const postedAmount =
          r.postedAmount != null
            ? Number(r.postedAmount)
            : Math.max(totalAmount - remainingAmount, 0);

        return {
          id: Number(r.id),
          groupNo: r.groupNo,
          clientName: r.clientName,
          cashTransactionId: r.cashTransactionId != null ? Number(r.cashTransactionId) : null,
          paymentDate: r.paymentDate,
          status: r.status ?? 'ACTIVE',
          count: Number(r.count),
          totalAmount,
          postedAmount,
          remainingAmount,
          receiverName: r.receiverName,
          paidByName: r.paidByName,
          expenseNos: r.expenseNos ?? '',
          narration: r.narration ?? '',
          accountingStatus: r.accountingStatus ?? 'PENDING',
          paymentPosted: !!r.paymentPosted,
          paymentStatus: r.paymentStatus ?? null,
          paymentVoucherNumber: r.paymentVoucherNumber ?? null,
          voucherJournalId: r.voucherJournalId != null ? Number(r.voucherJournalId) : null,
          voucherPostedAt: r.voucherPostedAt ?? null,
          voucherPostedByName: r.voucherPostedByName ?? null,
          sourceType: r.sourceType ?? 'LEGACY',
        };
      }) as MergedStiGroup[];
    },
  });
}

export interface BookStiGroupRequest {
  voucher_date: string;
  fiscal_period_id: number;
  narration: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
}

export async function bookStiGroup(
  groupId: number,
  payload: BookStiGroupRequest,
) {
  const { data } = await api.post<BookExpenseResponse>(
    `/accounting/sti/groups/${groupId}/book`,
    payload,
  );
  return data;
}

function mapDetail(raw: ExpenseDetailApiResponse['data']): SIExpenseDetail {
  return {
    id: raw.expenseId,
    expenseId: raw.expenseId,
    expenseNo: raw.expenseNo,
    salesInvoiceId: raw.salesInvoiceId,
    salesInvoiceNo: raw.salesInvoiceNo,
    clientId: raw.clientId,
    clientName: raw.clientName,
    contactPerson: raw.contactPersonName,
    expenseAmount: raw.expenseAmount,
    expenseType: raw.expenseType,
    expenseStatus: raw.expenseStatus,
    paymentDate: raw.paymentDate || null,
    remarks: raw.remarks,
    receiptNo: raw.receiptNo,
    paidBy: raw.paidBy ?? 0,
    paidByName: raw.paidByName ?? '',
    paymentStatus: mapPaymentStatus(raw.paymentStatus),
    sourceSystem: raw.sourceSystem,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    r2: raw.r2,
    accountingStatus: mapAccountingStatus(raw.accountingStatus),
    journalEntryId: raw.journalEntryId,
    voucherNumber: raw.voucherNumber,

    // extra detail fields
    postedAmount: raw.postedAmount,
    remainingAmount: raw.remainingAmount,
    accountingNarration: raw.accountingNarration,
    postedAt: raw.postedAt,
    postedByName: raw.postedByName,
    contactPersonName: raw.contactPersonName,
    auditEntries: (raw.auditEntries ?? []).map((a) => ({
      id: a.id,
      expenseId: a.expenseId,
      expenseNo: a.expenseNo,
      referenceType: a.referenceType,
      referenceId: a.referenceId,
      journalEntryId: a.journalEntryId,
      voucherNumber: a.voucherNumber,
      voucherDate: a.voucherDate,
      fiscalPeriodId: a.fiscalPeriodId,
      bookedAmount: a.bookedAmount,
      remainingAmount: a.remainingAmount,
      totalDebit: a.totalDebit,
      totalCredit: a.totalCredit,
      narration: a.narration,
      entryStatus: a.entryStatus,
      accountingStatus: mapAccountingStatus(a.accountingStatus),
      postedBy: a.postedBy,
      postedByName: a.postedByName,
      receivedByName: a.receivedByName ?? null,
      ledgerName: a.ledgerName ?? null,
      remarks: a.remarks,
      createdAt: a.createdAt,
    })),
  };
}

async function fetchExpenseById(id: number): Promise<SIExpenseDetail | null> {
  const { data } = await api.get<ExpenseDetailApiResponse>(
    `/cashier/si-expenses/paid/${id}`,
  );
  if (!data?.data) return null;
  return mapDetail(data.data);
}

// hook stays the same signature, just returns the richer type now
export function useSTIExpenseDetail(id: number | null) {
  return useQuery({
    queryKey: ['expense', 'si-expenses', 'detail', id],
    queryFn: () => fetchExpenseById(id as number),
    enabled: id != null,
    staleTime: 30 * 1000,
  });
}

export interface VoucherPrintApiData {
  auditId: number;
  expenseId: number;
  journalEntryId: number;
  voucherNo: string;
  voucherDate: string;
  amount: number;
  ledgerName: string;
  receivedByName: string;
  narration: string;
  preparedByName: string;
  currency: string;
}

export async function fetchVoucherPrint(
  expenseId: number,
  auditId: number,
): Promise<VoucherPrintApiData> {
  const { data } = await api.get<{ success: boolean; data: VoucherPrintApiData }>(
    `/cashier/si-expenses/paid/${expenseId}/vouchers/${auditId}/print`,
  );
  return data.data;
}

export function useMergedStiGroupDetail(groupId: number | null) {
  return useQuery({
    queryKey: ['expense', 'sti-merged', 'detail', groupId],
    enabled: groupId != null,
    staleTime: 20_000,
    queryFn: async () => {
      const { data } = await api.get<{ success: boolean; data: MergedStiGroupDetail }>(
        `/accounting/sti/groups/${groupId}`,
      );
      return data.data;
    },
  });
}

export async function fetchMergedItems(groupId: number) {
  const { data } = await api.get<{ success: boolean; data: MergedStiGroupDetail }>(
    `/accounting/sti/groups/${groupId}`,
  );
  return data.data?.items ?? [];
}

// ── New STI grouping workflow ────────────────────────────────────────────

export interface AvailableStiInvoice {
  id: number; // source STI expense_id, not the snapshot table primary key
  expenseNo: string;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  contactPerson: string;
  expenseAmount: number;
  expenseType: string;
  date: string | null;
  r1?: string | null;
  r2?: string | null;
}

export function useAvailableStisForGrouping(search: string) {
  return useQuery({
    queryKey: ['expense', 'sti-available-for-grouping', search],
    staleTime: 15_000,
    queryFn: async (): Promise<AvailableStiInvoice[]> => {
      const { data } = await api.get('/accounting/sti/available-for-grouping', {
        params: { page: 1, limit: 200, ...(search ? { search } : {}) },
      });
      return (data.data ?? []).map((row: any) => ({
        id: Number(row.expenseId ?? row.id),
        expenseNo: row.expenseNo ?? '',
        salesInvoiceNo: row.salesInvoiceNo ?? '',
        clientId: row.clientId != null ? Number(row.clientId) : null,
        clientName: row.clientName ?? '',
        contactPerson: row.contactPersonName ?? row.contactPerson ?? '',
        expenseAmount: Number(row.expenseAmount ?? 0),
        expenseType: row.expenseType ?? '',
        date: row.invoiceDate ?? row.createdAt ?? null,
        r1: row.r1 ?? null,
        r2: row.r2 ?? null,
      }));
    },
  });
}

export interface CreateStiGroupPayload {
  clientId: number | null;
  clientName: string;
  items: Array<{ expenseId: number; amount: number }>;
}

export function useCreateStiGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateStiGroupPayload) => {
      const { data } = await api.post('/accounting/sti/groups', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expense', 'sti-available-for-grouping'] });
      queryClient.invalidateQueries({ queryKey: ['expense', 'sti-merged'] });
    },
  });
}

export function useUpdateStiGroupItemAmount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { groupId: number; itemId: number; amount: number }) => {
      const { groupId, itemId, amount } = payload;
      const { data } = await api.patch(
        `/accounting/sti/groups/${groupId}/items/${itemId}`,
        { amount },
      );
      return data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['expense', 'sti-merged'] });
      queryClient.invalidateQueries({
        queryKey: ['expense', 'sti-merged', 'detail', variables.groupId],
      });
    },
  });
}

export interface CreateStiGroupPaymentRequest {
  payment_mode: 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';
  ledger_account_id: number;
  date: string;
  fiscal_period_id: number;
  reference_no?: string;
  narration: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
}

export async function createStiGroupPayment(
  groupId: number,
  payload: CreateStiGroupPaymentRequest,
) {
  const { data } = await api.post<BookExpenseResponse & { voucher_number?: string; already_exists?: boolean }>(
    `/accounting/sti/groups/${groupId}/payment`,
    payload,
  );
  return data;
}


export interface CreateCashierStiVoucherRequest {
  voucher_date: string;
  fiscal_period_id: number;
  narration: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
}

export async function createCashierStiVoucher(groupId: number, payload: CreateCashierStiVoucherRequest) {
  const { data } = await api.post(
    `/accounting/sti/groups/${groupId}/cash-payment-voucher`,
    payload,
  );
  return data;
}

export function useCreateCashierStiVoucher() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, payload }: { groupId: number; payload: CreateCashierStiVoucherRequest }) =>
      createCashierStiVoucher(groupId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expense', 'sti-merged'] });
      queryClient.invalidateQueries({ queryKey: ['expense', 'sti-merged', 'detail'] });
    },
  });
}
