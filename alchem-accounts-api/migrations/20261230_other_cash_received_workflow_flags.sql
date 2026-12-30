ALTER TABLE alchem_accounts_service.other_cash_received
  MODIFY COLUMN status VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN is_submitted_to_accounts TINYINT(1) NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN submitted_to_accounts_at DATETIME NULL AFTER is_submitted_to_accounts,
  ADD COLUMN voucher_created TINYINT(1) NOT NULL DEFAULT 0 AFTER voucher_id,
  ADD COLUMN voucher_no VARCHAR(80) NULL AFTER voucher_created,
  ADD COLUMN voucher_date DATE NULL AFTER voucher_no,
  ADD COLUMN voucher_created_by INT NULL AFTER voucher_date,
  ADD COLUMN voucher_created_at DATETIME NULL AFTER voucher_created_by,
  ADD COLUMN voucher_posted TINYINT(1) NOT NULL DEFAULT 0 AFTER voucher_created_at,
  ADD COLUMN voucher_posted_at DATETIME NULL AFTER voucher_posted;

-- Existing pending records are preserved as submitted; new records default to DRAFT.
UPDATE alchem_accounts_service.other_cash_received
SET is_submitted_to_accounts = 1
WHERE status IN ('PENDING_ACCOUNTS','UNDER_REVIEW','APPROVED','VOUCHER_CREATED','POSTED');
