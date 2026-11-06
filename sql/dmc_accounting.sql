-- Run on the ACCOUNTS database (default datasource), not the Inventory DB.
CREATE TABLE IF NOT EXISTS dmc_accounting (
  id                             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dmc_id                         BIGINT          NOT NULL,
  company_key                    INT             NULL,
  expense_journal_entry_id       BIGINT          NULL,
  expense_voucher_number         VARCHAR(64)     NULL,
  expense_booked_at              DATETIME        NULL,
  payment_id                     BIGINT          NULL,
  allocation_booked_at           DATETIME        NULL,
  allocation_journal_entry_id    BIGINT          NULL,
  allocation_voucher_number      VARCHAR(64)     NULL,
  allocated_at                   DATETIME        NULL,
  reimbursement_journal_entry_id BIGINT          NULL,
  reimbursement_voucher_number   VARCHAR(64)     NULL,
  reimbursement_booked_at        DATETIME        NULL,
  reimbursement_amount           DECIMAL(19, 2)  NULL,
  created_at                     TIMESTAMP(6)    NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at                     TIMESTAMP(6)    NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_dmc_accounting_dmc_id (dmc_id),
  KEY idx_dmc_accounting_company (company_key)
);
