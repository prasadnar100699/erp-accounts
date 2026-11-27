-- Run on the ACCOUNTS database (default datasource), not the HRMS DB.
CREATE TABLE IF NOT EXISTS employee_expense_accounting (
  id                        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  expense_kind              VARCHAR(10)     NOT NULL COMMENT 'ADVANCE | CLAIM',
  record_id                 BIGINT          NOT NULL COMMENT 'expense_advance_request.id or expense_claim.id (HRMS)',
  company_key               INT             NULL,
  expense_journal_entry_id  BIGINT          NULL,
  expense_voucher_number    VARCHAR(50)     NULL,
  expense_booked_at         DATETIME        NULL,
  payment_id                BIGINT          NULL,
  payment_journal_entry_id  BIGINT          NULL,
  payment_voucher_number    VARCHAR(50)     NULL,
  payment_booked_at         DATETIME        NULL,
  created_at                DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_employee_expense_kind_record (expense_kind, record_id),
  KEY idx_employee_expense_company (company_key)
);
