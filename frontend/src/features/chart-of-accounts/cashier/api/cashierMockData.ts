// src/features/cashier/api/cashierMockData.ts
//
// Static mock dataset used until the real Cashier API exists.
// Replace with actual API calls in cashierApi.ts when the backend is ready.

import type { SIExpense, PaymentHistoryRecord } from '../types/cashier.types';

const CLIENTS = [
  'Al Futtaim Group',
  'Emaar Properties',
  'Noon Trading LLC',
  'Gulf Craft Industries',
  'Majid Al Futtaim',
  'DAMAC Holdings',
  'Landmark Retail',
  'Sharaf Group',
];

const EXPENSE_TYPES = [
  'Delivery Charges',
  'Documentation Fee',
  'Handling Charges',
  'Clearance Fee',
  'Miscellaneous',
];

const CASHIERS = ['Fatima Al Zahra', 'Rashid Khan', 'Mona Suleiman'];

function pad(n: number, len = 4) {
  return String(n).padStart(len, '0');
}

function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

export const MOCK_SI_EXPENSES: SIExpense[] = Array.from({ length: 42 }).map((_, i) => {
  const idx = i + 1;
  const client = CLIENTS[i % CLIENTS.length];
  const expenseType = EXPENSE_TYPES[i % EXPENSE_TYPES.length];
  const isPaid = i % 3 === 0;
  const isCancelled = i % 11 === 0 && !isPaid;
  const status = isCancelled ? 'Cancelled' : isPaid ? 'Paid' : 'Pending';
  const created = daysAgo(idx % 20);

  return {
    id: idx,
    expenseNo: `EXP-${pad(1000 + idx)}`,
    salesInvoice: `SI-${pad(2200 + idx)}`,
    client,
    contactPerson: `${client.split(' ')[0]} Contact ${idx}`,
    expenseAmount: Math.round((500 + i * 137.5) * 100) / 100,
    expenseType,
    status,
    createdDate: created,
    paymentDate: status === 'Paid' ? daysAgo(Math.max(idx % 20 - 1, 0)) : null,
    remarks: status === 'Paid' ? 'Paid in full at counter.' : null,
    cashierName: status === 'Paid' ? CASHIERS[i % CASHIERS.length] : null,
    receiptNo: status === 'Paid' ? `RCPT-${pad(5000 + idx)}` : null,
  };
});

export const MOCK_PAYMENT_HISTORY: PaymentHistoryRecord[] = MOCK_SI_EXPENSES
  .filter((e) => e.status === 'Paid')
  .map((e, i) => ({
    id: e.id,
    receiptNo: e.receiptNo as string,
    expenseNo: e.expenseNo,
    salesInvoice: e.salesInvoice,
    client: e.client,
    contactPerson: e.contactPerson,
    amount: e.expenseAmount,
    expenseType: e.expenseType,
    paidDate: e.paymentDate as string,
    cashier: e.cashierName as string,
    remarks: e.remarks,
  }));

export const MOCK_CLIENTS = CLIENTS;
export const MOCK_CASHIERS = CASHIERS;
