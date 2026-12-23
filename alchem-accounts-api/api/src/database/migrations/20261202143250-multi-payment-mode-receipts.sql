ALTER TABLE payment_mode
  ADD COLUMN IF NOT EXISTS code VARCHAR(30) NULL AFTER name,
  ADD COLUMN IF NOT EXISTS category ENUM('CASH','BANK','CHEQUE','WALLET') NOT NULL DEFAULT 'BANK' AFTER code,
  ADD COLUMN IF NOT EXISTS auto_post TINYINT NOT NULL DEFAULT 1 AFTER category,
  ADD COLUMN IF NOT EXISTS allow_cash_client TINYINT NOT NULL DEFAULT 1 AFTER auto_post,
  ADD COLUMN IF NOT EXISTS allow_credit_client TINYINT NOT NULL DEFAULT 1 AFTER allow_cash_client,
  ADD COLUMN IF NOT EXISTS show_in_cashier TINYINT NOT NULL DEFAULT 1 AFTER allow_credit_client;

SET @uq_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'payment_mode'
    AND index_name = 'uq_payment_mode_code'
);
SET @uq_sql = IF(@uq_exists = 0,
  'ALTER TABLE payment_mode ADD UNIQUE KEY uq_payment_mode_code (code)',
  'SELECT 1');
PREPARE uq_stmt FROM @uq_sql;
EXECUTE uq_stmt;
DEALLOCATE PREPARE uq_stmt;

UPDATE payment_mode SET code='CASH', category='CASH', auto_post=1, allow_cash_client=1, allow_credit_client=1 WHERE name='Cash';
UPDATE payment_mode SET code='BANK_TRANSFER', category='BANK', auto_post=1, allow_cash_client=1, allow_credit_client=1 WHERE name='Bank Transfer';
UPDATE payment_mode SET code='CHEQUE', category='CHEQUE', auto_post=0, allow_cash_client=0, allow_credit_client=1 WHERE name='Cheque';
UPDATE payment_mode SET code='OV', category='BANK', auto_post=1, allow_cash_client=0, allow_credit_client=1 WHERE name LIKE 'Ordre de Virement%';
UPDATE payment_mode SET code='IBB_MPLUS', category='WALLET', auto_post=1, allow_cash_client=1, allow_credit_client=0 WHERE name='IBB M PLUS';
UPDATE payment_mode SET code='ADV_ADJ', show_in_cashier=0 WHERE name='Advance Adjustment';
UPDATE payment_mode SET code='CN_ADJ', show_in_cashier=0 WHERE name='Credit Note Adjustment';

ALTER TABLE cash_transactions
  ADD COLUMN IF NOT EXISTS payment_mode_id INT NULL AFTER ledger_account_id,
  ADD COLUMN IF NOT EXISTS reference_no VARCHAR(100) NULL AFTER payment_mode_id,
  ADD COLUMN IF NOT EXISTS instrument_date DATE NULL AFTER reference_no,
  ADD COLUMN IF NOT EXISTS clearance_status ENUM('NOT_REQUIRED','PENDING','CLEARED','REJECTED') NOT NULL DEFAULT 'NOT_REQUIRED' AFTER instrument_date;

ALTER TABLE ar_receipts
  ADD COLUMN IF NOT EXISTS ledger_account_id BIGINT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS cheque_number VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS cheque_date DATE NULL;
