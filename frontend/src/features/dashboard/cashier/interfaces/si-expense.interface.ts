// src/modules/accounting/cashier/interfaces/si-expense.interface.ts
//
// Shape returned by CashierRepository's raw QueryBuilder select. This is an
// internal contract between the repository and service layers only -- it is
// already aliased to business-friendly names at the SQL level (see
// CashierRepository), but is still considered internal because it has not
// yet been through response-shape/typing normalization (e.g. decimal
// strings -> numbers, Date -> ISO date string) done by CashierService.

export interface SiExpenseRaw {
  id: number;
  expenseNo: string | null;
  salesInvoiceNo: string | null;
  clientId: number | null;
  clientName: string | null;
  contactPerson: string | null;
  expenseAmount: string | number | null;
  expenseType: string | null;
  status: string | null;
  createdDate: Date | string | null;
  invoiceDate: Date | string | null;
}

export interface PaginatedRaw<T> {
  rows: T[];
  total: number;
}
