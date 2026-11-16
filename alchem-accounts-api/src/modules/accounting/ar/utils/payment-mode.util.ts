// src/modules/accounting/ar/utils/payment-mode.util.ts

/**
 * client_payment_mode values on sales_head: 'Cash' | 'Credit' | 'Both'.
 * Cash invoices are settled immediately and must not appear in AR
 * (outstanding, aging, receipt allocation). Credit, Both and NULL stay in.
 *
 * @param alias table alias (or table name) of sales_head in the query
 */
export const notCashPaymentModeSql = (alias = 'sh'): string =>
  `UPPER(TRIM(COALESCE(${alias}.client_payment_mode, ''))) <> 'CASH'`;