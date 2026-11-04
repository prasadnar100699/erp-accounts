-- Run on the ACCOUNTS database (default datasource), not the Inventory DB.
CREATE TABLE IF NOT EXISTS exoneration_accounting (
  id                          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  exoneration_id              BIGINT          NOT NULL,
  company_key                 INT             NULL,
  expense_journal_entry_id    BIGINT          NULL,
  expense_voucher_number      VARCHAR(50)     NULL,
  expense_booked_at           DATETIME        NULL,
  payment_id                  BIGINT          NULL,
  payment_journal_entry_id    BIGINT          NULL,
  payment_voucher_number      VARCHAR(50)     NULL,
  payment_booked_at           DATETIME        NULL,
  created_at                  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_exoneration_accounting_exoneration (exoneration_id),
  KEY idx_exoneration_accounting_company (company_key)
);
