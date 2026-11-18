-- Run on the ACCOUNTS database (default datasource), not the Inventory DB.
CREATE TABLE IF NOT EXISTS purchase_expense_accounting (
  id                         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  expense_id                 BIGINT          NOT NULL,
  company_key                INT             NULL,
  expense_journal_entry_id   BIGINT          NULL,
  expense_voucher_number     VARCHAR(64)     NULL,
  expense_booked_at          DATETIME        NULL,
  payment_id                 BIGINT          NULL,
  created_at                 TIMESTAMP(6)    NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at                 TIMESTAMP(6)    NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_purchase_expense_accounting_expense_id (expense_id),
  KEY idx_purchase_expense_accounting_company (company_key)
);
