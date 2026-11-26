// src/features/cashier/api/cashVoucherAdapters.ts
//
// Maps each existing source (SI expense, purchase cash expense, DMC, cash sales)
// into the unified CashVoucherRow.

import type { SIExpense } from '../types/cashier.types';
import { SOURCE_LABEL, type CashVoucherRow } from '../types/cashVoucher.types';
import type { PurchaseCashExpense } from './purchaseCashExpenseApi';
import type { CashDmc } from './dmcApi';
import { getDefaultCurrencyCode } from '@/lib/currencyFormatting';

// NOTE: the backend has no "department" field yet. Until it does, department is
// derived from the source type. Replace with the real field when available.
export const DEPARTMENT_BY_SOURCE = {
  SI_EXPENSE: 'Sales',
  PURCHASE_EXPENSE: 'Purchase',
  DMC: 'Importation',
  PAYROLL: 'HR',
  CASH_SALES_INVOICE: 'Sales',
  EMPLOYEE_ADVANCE: 'HR',
  EMPLOYEE_CLAIM: 'HR',
} as const;

export const ALL_DEPARTMENTS = Array.from(new Set(Object.values(DEPARTMENT_BY_SOURCE)));

export function currentUserName(): string {
  try {
    const u = JSON.parse(localStorage.getItem('user') || '{}');
    return u.name || u.full_name || u.username || '';
  } catch {
    return '';
  }
}

// ── SI Expense (client commission paid out in cash) ──────────────────────
export function fromSiExpense(e: SIExpense): CashVoucherRow | null {
  if (e.status === 'Cancelled') return null;
  const paid = e.status === 'Paid';
  return {
    key: `SI_EXPENSE-${e.id}`,
    sourceType: 'SI_EXPENSE',
    sourceId: e.id,
    direction: 'PAYMENT',
    voucherNo: e.expenseNo,
    date: (paid ? e.paymentDate : null) || e.createdDate,
    voucherType: SOURCE_LABEL.SI_EXPENSE,
    department: DEPARTMENT_BY_SOURCE.SI_EXPENSE,
    amount: Number(e.expenseAmount ?? 0),
    currency: getDefaultCurrencyCode(),
    party: e.client || '',
    status: paid ? 'PAID' : 'UNPAID',
    preparedBy: e.cashierName ?? null,
    approvedBy: null, // backend only exposes approval_status, not the approver
    attachmentUrl: null,
    receipt: e,
    raw: e,
  };
}

// ── Purchase (importation) cash expense ──────────────────────────────────
export function fromPurchaseExpense(r: PurchaseCashExpense): CashVoucherRow {
  const paid = r.status !== 'NOT_PAID';
  const amount = Number(r.localAmount ?? r.amount ?? 0);
  const voucherNo = r.invoiceNumber || `PE-${r.expenseId}`;
  return {
    key: `PURCHASE_EXPENSE-${r.expenseId}`,
    sourceType: 'PURCHASE_EXPENSE',
    sourceId: r.expenseId,
    direction: 'PAYMENT',
    voucherNo,
    date: (paid ? r.paymentDate : null) || r.invoiceDate || '',
    voucherType: SOURCE_LABEL.PURCHASE_EXPENSE,
    department: DEPARTMENT_BY_SOURCE.PURCHASE_EXPENSE,
    amount,
    currency: r.localCurrency || r.currencyCode || getDefaultCurrencyCode(),
    party: r.payeeName || r.accountName || r.narration || '',
    status: paid ? 'PAID' : 'UNPAID',
    preparedBy: paid ? currentUserName() || null : null,
    approvedBy: r.approvedBy ?? null,
    attachmentUrl: null,
    receipt: {
      id: r.expenseId,
      expenseNo: voucherNo,
      salesInvoice: r.invoiceNumber || '',
      client: r.payeeName || '',
      contactPerson: '',
      expenseAmount: amount,
      expenseType: 'PURCHASE_EXPENSE',
      status: 'Paid',
      createdDate: r.invoiceDate || r.paymentDate || '',
      paymentDate: r.paymentDate ?? null,
      remarks: r.narration ?? null,
      cashierName: currentUserName() || null,
      receiptNo: r.cashTransactionId ? `CT-${r.cashTransactionId}` : null,
    },
    raw: r,
  };
}

// ── DMC (cash mode only) ─────────────────────────────────────────────────
export function fromDmc(d: CashDmc): CashVoucherRow {
  const paid = !!d.cashPaid;
  const amount = Number(d.totalAmount ?? 0);
  const voucherNo = d.dmcNumber || `DMC-${d.dmcId}`;
  return {
    key: `DMC-${d.dmcId}`,
    sourceType: 'DMC',
    sourceId: d.dmcId,
    direction: 'PAYMENT',
    voucherNo,
    date: (paid ? d.cashPaidDate : null) || d.dmcDate || '',
    voucherType: SOURCE_LABEL.DMC,
    department: DEPARTMENT_BY_SOURCE.DMC,
    amount,
    currency: getDefaultCurrencyCode(),
    party: d.paymentPurpose || 'DMC',
    status: paid ? 'PAID' : 'UNPAID',
    preparedBy: paid ? d.cashPaidByName || null : null,
    approvedBy: null,
    attachmentUrl: null,
    receipt: {
      id: d.dmcId,
      expenseNo: voucherNo,
      salesInvoice: d.voucherNumber || '',
      client: d.paymentPurpose || 'DMC',
      contactPerson: '',
      expenseAmount: amount,
      expenseType: 'DMC',
      status: 'Paid',
      createdDate: d.dmcDate || d.cashPaidDate || '',
      paymentDate: d.cashPaidDate ?? null,
      remarks: d.paymentPurpose ?? null,
      cashierName: d.cashPaidByName || currentUserName() || null,
      receiptNo: d.cashTransactionId ? `CT-${d.cashTransactionId}` : null,
    },
    raw: d,
  };
}

// ── Cash sales invoice (money coming IN) ─────────────────────────────────
// Backend endpoint does not exist yet. This is the shape the UI expects from it.
export interface CashSalesReceiptApiItem {
  id: number;
  invoiceNo: string;
  invoiceDate: string;
  clientName: string;
  amount: number;
  currencyCode?: string | null;
  department?: string | null;
  received: boolean;
  receivedDate?: string | null;
  receivedByName?: string | null;
  preparedByName?: string | null;
  approvedByName?: string | null;
  attachmentUrl?: string | null;
}

export function fromCashSale(s: CashSalesReceiptApiItem): CashVoucherRow {
  return {
    key: `CASH_SALES_INVOICE-${s.id}`,
    sourceType: 'CASH_SALES_INVOICE',
    sourceId: s.id,
    direction: 'RECEIVE',
    voucherNo: s.invoiceNo,
    date: s.receivedDate || s.invoiceDate,
    voucherType: SOURCE_LABEL.CASH_SALES_INVOICE,
    department: s.department || DEPARTMENT_BY_SOURCE.CASH_SALES_INVOICE,
    amount: Number(s.amount ?? 0),
    currency: s.currencyCode || getDefaultCurrencyCode(),
    party: s.clientName,
    status: s.received ? 'RECEIVED' : 'NOT_RECEIVED',
    preparedBy: s.preparedByName ?? null,
    approvedBy: s.approvedByName ?? null,
    attachmentUrl: s.attachmentUrl ?? null,
    receipt: {
      id: s.id,
      expenseNo: s.invoiceNo,
      salesInvoice: s.invoiceNo,
      client: s.clientName,
      contactPerson: '',
      expenseAmount: Number(s.amount ?? 0),
      expenseType: 'CASH_SALES_INVOICE',
      status: s.received ? 'Paid' : 'Pending',
      createdDate: s.invoiceDate,
      paymentDate: s.receivedDate ?? null,
      remarks: null,
      cashierName: s.receivedByName ?? null,
      receiptNo: null,
    },
    raw: s,
  };
}
