-- Run against the Accounts database. The service also creates this table lazily.
CREATE TABLE IF NOT EXISTS inventory_accounting_posting_history (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source_type VARCHAR(40) NOT NULL, source_id VARCHAR(100) NOT NULL,
  source_number VARCHAR(120) NULL, source_date DATETIME NULL, posting_date DATE NULL,
  company_key VARCHAR(100) NULL, supplier_key BIGINT NULL,
  amount DECIMAL(19,4) NOT NULL DEFAULT 0, currency VARCHAR(12) NULL, narration TEXT NULL,
  posting_status ENUM('PENDING','POSTED','FAILED','BLOCKED') NOT NULL DEFAULT 'PENDING',
  event_code VARCHAR(60) NULL, journal_entry_id BIGINT NULL, voucher_number VARCHAR(100) NULL,
  attempt_count INT NOT NULL DEFAULT 0, last_error TEXT NULL, source_snapshot JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_inventory_source (source_type, source_id),
  KEY idx_inventory_status (posting_status), KEY idx_inventory_date (source_date),
  KEY idx_inventory_company (company_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
