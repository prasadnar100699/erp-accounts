-- Accounts-owned document metadata.
-- The Users database remains read-only; legacy documents continue to be read
-- from the Users database while new Accounts uploads are recorded here.
CREATE TABLE IF NOT EXISTS account_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  document_name VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(1000) NOT NULL,
  document_category VARCHAR(100) NOT NULL,
  doc_type_key BIGINT NULL,
  doc_type_name VARCHAR(255) NULL,
  transaction_key VARCHAR(191) NOT NULL,
  beneficiary_key BIGINT NULL,
  row_id VARCHAR(191) NULL,
  mime_type VARCHAR(150) NOT NULL,
  file_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_by BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_account_documents_transaction (transaction_key, created_at),
  KEY idx_account_documents_category (document_category),
  KEY idx_account_documents_beneficiary (beneficiary_key),
  KEY idx_account_documents_row (transaction_key, row_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
