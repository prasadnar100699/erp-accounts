-- Payment waiting-list field synchronization and SWIFT document records.
-- sent_to_bank_date, payment_date, swift_copy_id and swift_copy_updated_date
-- are expected to exist on Inventory.payment_waiting_list.

CREATE TABLE IF NOT EXISTS agent_payment_swift_document (
  id BIGINT NOT NULL AUTO_INCREMENT,
  payment_id BIGINT NOT NULL,
  payment_waiting_id BIGINT NOT NULL,
  version_no INT NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NULL,
  file_size BIGINT NULL,
  uploaded_by INT NOT NULL,
  uploaded_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  is_current TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_agent_swift_version (payment_id, version_no),
  KEY idx_agent_swift_current (payment_id, is_current),
  KEY idx_agent_swift_waiting (payment_waiting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ap_payment_swift_document (
  id BIGINT NOT NULL AUTO_INCREMENT,
  payment_id INT NOT NULL,
  source_payment_waiting_id INT NOT NULL,
  version_no INT NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NULL,
  file_size BIGINT NULL,
  sha256 CHAR(64) NULL,
  is_current TINYINT NOT NULL DEFAULT 1,
  uploaded_by INT NOT NULL,
  uploaded_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  replaced_by INT NULL,
  replaced_at DATETIME(6) NULL,
  replace_reason VARCHAR(500) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_swift_version (payment_id, version_no),
  KEY idx_swift_current (payment_id, is_current)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
