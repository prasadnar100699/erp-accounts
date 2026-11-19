-- 2026-11-18  Chart of Accounts: audit log table + BIF-only + fixed primary groups
-- MySQL / MariaDB. Run once. If you use TypeORM synchronize or migrations you
-- can skip the CREATE TABLE (the CoaAuditLog entity describes the same table).

CREATE TABLE IF NOT EXISTS coa_audit_logs (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id        INT            NOT NULL,
  account_code      VARCHAR(50)    NOT NULL,
  account_name      VARCHAR(255)   NOT NULL,
  action            VARCHAR(30)    NOT NULL,
  old_values        LONGTEXT       NULL,
  new_values        LONGTEXT       NULL,
  changed_fields    LONGTEXT       NULL,
  summary           VARCHAR(500)   NULL,
  performed_by_id   VARCHAR(64)    NULL,
  performed_by_name VARCHAR(150)   NULL,
  source            VARCHAR(20)    NOT NULL DEFAULT 'UI',
  ip_address        VARCHAR(64)    NULL,
  user_agent        VARCHAR(255)   NULL,
  batch_id          VARCHAR(64)    NULL,
  created_at        DATETIME(6)    NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY idx_coa_audit_account (account_id, created_at),
  KEY idx_coa_audit_action (action),
  KEY idx_coa_audit_user (performed_by_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- The 7 primary groups are created/aligned automatically on app start by
-- CoaPrimaryGroupSeeder (idempotent). Nothing to insert by hand.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- REVIEW BEFORE RUNNING (left commented on purpose)
-- ---------------------------------------------------------------------------

-- 1) Existing accounts that are NOT in BIF. Decide per row; if any of these
--    already have postings, converting the currency changes their meaning.
-- SELECT id, code, name, currency FROM chart_of_accounts
--  WHERE currency IS NULL OR currency <> 'BIF';
--
-- UPDATE chart_of_accounts SET currency = 'BIF'
--  WHERE currency IS NULL OR currency <> 'BIF';

-- 2) Top-level accounts outside the 7 primary groups (e.g. legacy "Income",
--    "Expenses"). Re-parent their children under the right primary group, then
--    deactivate or delete the legacy root.
-- SELECT id, code, name, account_type FROM chart_of_accounts
--  WHERE parent_id IS NULL
--    AND UPPER(name) NOT IN ('CURRENT ASSETS','CURRENT LIABILITIES','CAPITAL & EQUITY',
--        'DIRECT INCOME','INDIRECT INCOME','DIRECT EXPENSES','INDIRECT EXPENSES');
