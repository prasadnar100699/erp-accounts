// frontend/src/types/types.ts
export enum AppRoute {
  DASHBOARD = '/',
  // Accounting
  CHART_OF_ACCOUNTS = '/accounting/coa',
  GENERAL_LEDGER = '/accounting/ledger',
  JOURNAL_ENTRIES = '/accounting/journals',
  FX_REVALUATION = '/accounting/fx-revaluation',
  ACCOUNTING_EVENTS = '/accounting/events',
  ACCOUNTING_EVENT_MAPPINGS = '/accounting/event-mappings',
  // Receivables
  CUSTOMERS = '/receivables/customers',
  CUSTOMER_DETAIL = '/receivables/customers/:id',
  CUSTOMER_PAYMENTS = '/receivables/payments',
  RECEIPTS = '/receivables/receipts',
  RECEIPT_DETAIL = '/receivables/receipts/:id',
  AR_AGING = '/receivables/aging',
  AR_LEDGER = '/receivables/ledger',
  // (Removed AR Demo Module routes)
  // Payables
  // PURCHASE_BILLS = '/payables/purchase-bills',
  SUPPLIERS = '/payables/suppliers',
  SUPPLIER_DETAIL = '/payables/suppliers/:id',
  SUPPLIER_PAYMENTS = '/payables/payments',
  SUPPLIER_PAYMENT_ADD = '/payables/payments/:id/add',
  SUPPLIER_LEDGER = '/payables/suppliers/:id/ledger',
  SUPPLIER_LEDGER_PAGE = '/payables/suppliers/supplier-ledger',
  AP_AGING = '/payables/aging',
  SUPPLIER_INVOICE_AGING = '/ap/supplier-invoices/:supplier_key',
  // Expenses
  EXPENSE_CLAIMS = '/expenses/claims',
  EXPENSE_CLAIMS_NEW = '/expenses/claims/new',
  MANUAL_EXPENSES = '/expenses/manual',
  MANUAL_EXPENSES_NEW = '/expenses/manual/new',
  // Cashier
  CASH_DESK = '/cashier/cash-desk',
  CASH_HISTORY = '/cashier/cash-history',
  STI_CASH = '/cashier/sti-cash',
  CUSTOMER_RECEIPTS = '/cashier/customer-receipts',
  // Reports
  TRIAL_BALANCE = '/reports/trial-balance',
  PROFIT_LOSS = "/reports/profit-loss",
  BALANCE_SHEET = "/reports/balance-sheet",
  CASH_FLOW = "/reports/cash-flow",
  // Integrations
  SYNC_SALES = '/integrations/sync-sales',
  SYNC_PURCHASE = '/integrations/sync-purchase',
  SYNC_LOGS = '/sync/logs',
  // Approval Request
  APPROVAL_REQUESTS = '/approval-requests',
  SUPPLIERS_PAYMENT_REQUEST = '/approval-requests/suppliers',
  EXPENSE_PAYMENT_REQUEST = '/approval-requests/expenses',
  EMPLOYEE_PAYMENT_REQUEST = '/approval-requests/employees',
  // System
  AUDIT_TRAIL = '/audit',
  SETTINGS = '/settings'
}

export type Currency = 'BIF' | 'EUR' | 'CHF' | 'GBP' | 'JPY' | 'INR';

export interface Invoice {
  id: string;
  number: string;
  date: string;
  entity: string;
  amount: number;
  currency: Currency;
  status: 'Paid' | 'Unpaid' | 'Overdue' | 'Draft';
  fxRate: number;
  amountBase: number;
}

export interface Customer {
  id: string;
  name: string;
  creditLimit: number; // From client_master.credit_limit
  totalOutstanding: number; // Sum of outstanding invoices from ar_invoice_state
  openInvoices: number; // Count of invoices where outstanding_amount > 0
  hasOverdue: boolean; // True if ANY invoice has due_date < today AND outstanding > 0
  overdueStatus: string; // 'YES' or 'NO' for display
  currency: string; // Currency code (e.g., 'BIF')
}

export interface LedgerEntry {
  id: string;
  date: string;
  account: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  reference: string;
}

export interface SyncJob {
  id: string;
  type: string;
  startTime: string;
  duration: string;
  status: 'Success' | 'Failed' | 'In Progress';
  records: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  module: string;
  details: string;
  ipAddress: string;
}

export interface ExpenseClaim {
  id: string;
  date: string;
  employee: string;
  category: string;
  amount: number;
  currency: string;
  status: 'Draft' | 'Approved' | 'Paid' | 'Rejected';
}

export interface ManualExpense {
  id?: string;
  date: string;
  payee: string;
  account: string; // GL account
  description?: string;
  amount: number | string;
  currency: Currency;
  tax?: string | number;
  reference?: string;
  costCenter?: string;
}
