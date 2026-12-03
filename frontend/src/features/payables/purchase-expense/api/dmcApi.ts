import api from '@/lib/api';
import type { Dmc, DmcListResponse } from '../types/dmc.types';
import type { DmcFilterOptions, FilterQuery } from '../types/filters.types';

function normalizeDmc(raw: any): Dmc {
  return {
    dmcId: Number(raw.dmcId ?? raw.dmc_id ?? raw.dmcid),
    dmcNumber: raw.dmcNumber ?? raw.dmc_number ?? null,
    dmcDate: raw.dmcDate ?? raw.dmc_date ?? null,
    entryDate: raw.entryDate ?? raw.entry_date ?? null,
    chequeDate: raw.chequeDate ?? raw.cheque_date ?? null,
    chequeNumber: raw.chequeNumber ?? raw.cheque_number ?? null,
    companyKey: raw.companyKey != null ? Number(raw.companyKey) : null,
    invoiceKey: raw.invoiceKey != null ? Number(raw.invoiceKey) : null,
    modeOfPayment: raw.modeOfPayment ?? raw.mode_of_payment ?? null,
    totalAmount: raw.totalAmount != null ? Number(raw.totalAmount) : null,
    userId: raw.userId != null ? Number(raw.userId) : null,
    voucherNumber: raw.voucherNumber ?? raw.voucher_number ?? null,
    bankKey: raw.bankKey != null ? Number(raw.bankKey) : null,
    paymentPurpose: raw.paymentPurpose ?? raw.payment_purpose ?? null,
    supplementDmcAmount:
      raw.supplementDmcAmount != null ? Number(raw.supplementDmcAmount) : null,
    globalReimbursable: !!raw.globalReimbursable,
    amountReturnDate: raw.amountReturnDate ?? raw.amount_return_date ?? null,
    bankReturn: raw.bankReturn != null ? Number(raw.bankReturn) : null,
    reimbursableAmount: Number(raw.reimbursableAmount ?? 0),
    reimbursementStatus: raw.reimbursementStatus ?? 'No Reimbursable',

    // Expense JV
    dmcBooked: !!(raw.dmcBooked ?? raw.dmc_booked),
    dmcExpenseVoucherNumber:
      raw.dmcExpenseVoucherNumber ?? raw.dmc_expense_voucher_number ?? null,
    dmcJournalEntryId:
      raw.dmcJournalEntryId != null
        ? Number(raw.dmcJournalEntryId)
        : raw.dmc_journal_entry_id != null
          ? Number(raw.dmc_journal_entry_id)
          : null,
    dmcExpenseBookedAt: raw.dmcExpenseBookedAt ?? raw.dmc_expense_booked_at ?? null,

    // Allocation / payment
    dmcAllocated: !!(raw.dmcAllocated ?? raw.dmc_allocated),
    dmcAllocationVoucherNumber:
      raw.dmcAllocationVoucherNumber ?? raw.dmc_allocation_voucher_number ?? null,
    dmcAllocationJournalEntryId:
      raw.dmcAllocationJournalEntryId != null
        ? Number(raw.dmcAllocationJournalEntryId)
        : raw.dmc_allocation_journal_entry_id != null
          ? Number(raw.dmc_allocation_journal_entry_id)
          : null,
    dmcAllocationBookedAt:
      raw.dmcAllocationBookedAt ?? raw.dmc_allocation_booked_at ?? null,
    paymentId:
      raw.paymentId != null
        ? Number(raw.paymentId)
        : raw.payment_id != null
          ? Number(raw.payment_id)
          : null,

    // Reimbursement JV
    reimbursementBooked: !!(
      raw.reimbursementBooked ?? raw.reimbursement_booked
    ),
    reimbursementVoucherNumber:
      raw.reimbursementVoucherNumber ??
      raw.reimbursement_voucher_number ??
      null,
    reimbursementJournalEntryId:
      raw.reimbursementJournalEntryId != null
        ? Number(raw.reimbursementJournalEntryId)
        : raw.reimbursement_journal_entry_id != null
          ? Number(raw.reimbursement_journal_entry_id)
          : null,
    reimbursementBookedAt:
      raw.reimbursementBookedAt ?? raw.reimbursement_booked_at ?? null,
    reimbursementAmount:
      raw.reimbursementAmount != null
        ? Number(raw.reimbursementAmount)
        : raw.reimbursement_amount != null
          ? Number(raw.reimbursement_amount)
          : null,

    cashPaid: !!(raw.cashPaid ?? raw.cash_paid),
    cashTransactionId:
      raw.cashTransactionId != null
        ? Number(raw.cashTransactionId)
        : raw.cash_transaction_id != null
          ? Number(raw.cash_transaction_id)
          : null,
    cashPaidDate: raw.cashPaidDate ?? raw.cash_paid_date ?? null,
    cashPaidByName: raw.cashPaidByName ?? raw.cash_paid_by_name ?? null,

    // Overall status from backend
    accountingStatus:
      raw.accountingStatus ?? raw.accounting_status ?? 'NOT_BOOKED',
  };
}

export async function getDmcs(
  companyKey: number | null,
  query: FilterQuery = {},
): Promise<DmcListResponse> {
  const res = await api.get('/dmcs', {
    params: { ...query, company_key: companyKey ?? undefined },
  });
  const raw = Array.isArray(res.data) ? res.data : res.data?.items ?? [];
  const items = raw.map(normalizeDmc);
  return { items, total: items.length };
}

export async function getDmcFilterOptions(
  companyKey: number,
): Promise<DmcFilterOptions> {
  const res = await api.get('/dmcs/filter-options', {
    params: { company_key: companyKey },
  });
  return res.data;
}

export async function getDmcDetail(dmcId: number) {
  const res = await api.get(`/dmcs/${dmcId}`);
  return res.data;
}

export type BookDmcExpensePayload = {
  dmc_id: number;
  date: string;
  fiscal_period_id: number;
  narration: string;
  reference?: string;
  /** 'expense' (default) or 'reimbursement' */
  mode?: 'expense' | 'reimbursement';
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
};

export async function bookDmcExpense(payload: BookDmcExpensePayload) {
  const res = await api.post('/dmcs/book-expense', payload);
  return res.data;
}

export type AllocateDmcCashPayload = {
  dmc_id: number;
  date: string;
  fiscal_period_id: number;
  narration: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
};

export async function allocateDmcCash(payload: AllocateDmcCashPayload) {
  const res = await api.post('/dmcs/allocate-cash', payload);
  return res.data;
}

export async function getPaymentIdForDmc(dmcId: number): Promise<number | null> {
  const res = await api.get(`/dmcs/${dmcId}/payment-check`);
  return res.data?.payment_id != null ? Number(res.data.payment_id) : null;
}

export async function fetchDmcVoucherPdf(dmcId: number): Promise<Blob> {
  const res = await api.get(`/dmcs/${dmcId}/voucher/pdf`, {
    responseType: 'blob',
  });
  return new Blob([res.data]);
}