export enum AuditSourceTable {
  AP_PAYMENTS = 'ap_payments',
  AP_PAYMENT_AUDIT = 'ap_payment_audit',
  AP_INVOICE_STATE = 'ap_invoice_state',

  AR_RECEIPTS = 'ar_receipts',
  AR_INVOICE_STATE = 'ar_invoice_state',
  AR_RECEIPT_ALLOCATION = 'ar_receipt_allocation',
  AR_MANUAL_ADJUSTMENTS = 'ar_manual_adjustments',
  AR_RECEIPT_PAYMENT_DETAILS = 'ar_receipt_payment_details',

  JOURNAL_ENTRIES = 'journal_entries',
  JOURNAL_LINES = 'journal_lines',
  GENERAL_LEDGER = 'general_ledger_entries',

  ACCOUNTING_SYNC = 'accounting_sync_log',

  AUDIT_LOGS = 'audit_logs',

  FX_DAILY_RATES = 'fx_daily_rates',
  FX_REVALUATION = 'fx_revaluation_run',

  CHART_OF_ACCOUNTS = 'chart_of_accounts',

  EXPENSE_VOUCHERS = 'expense_vouchers',
  EXPENSE_CLAIMS = 'expense_claims',
}
