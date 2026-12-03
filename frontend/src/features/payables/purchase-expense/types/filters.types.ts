/** 'ALL' means the filter is off and is not sent to the backend. */
export interface PurchaseExpenseFilters {
  search: string;
  /** YYYY-MM-DD. The date range is mandatory. */
  dateFrom: string;
  dateTo: string;

  // Bank / Cheque and Cash Allocation
  accountType: string;
  supportingAccountKey: string;
  currencyCode: string;
  transportMode: string;
  reimbursement: 'ALL' | 'YES' | 'NO';

  // Bank / Cheque only
  type: 'ALL' | 'Purchase Expense' | 'Exoneration';
  status: 'ALL' | 'NOT_BOOKED' | 'EXPENSE_BOOKED' | 'POSTED' | 'PAID';
  paymentMethod: string;
  bankKey: string;

  // Cash Allocation only
  cashStatus: 'ALL' | 'NOT_PAID' | 'CASH_PAID' | 'PAID';
}

export interface DmcFilters {
  search: string;
  dateField: 'dmc_date' | 'entry_date' | 'cheque_date';
  dateFrom: string;
  dateTo: string;
  paymentPurpose: string;
  bankKey: string;
  reimbursementStatus: string;
  accountingStatus: string;
  cashStatus: 'ALL' | 'NOT_PAID' | 'CASH_PAID' | 'PAID';
}

/** Query string parameters, named as the backend DTOs expect them. */
export type FilterQuery = Record<string, string>;

export interface SelectOption {
  value: string;
  label: string;
}

export interface PurchaseExpenseFilterOptions {
  accountTypes: string[];
  transportModes: string[];
  paymentMethods: string[];
  currencies: string[];
  supportingAccounts: SelectOption[];
  banks: SelectOption[];
}

export interface DmcFilterOptions {
  paymentPurposes: string[];
  banks: SelectOption[];
}
