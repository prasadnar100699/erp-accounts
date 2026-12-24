CREATE TABLE IF NOT EXISTS ar_receipt_edit_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  receipt_id BIGINT UNSIGNED NOT NULL,
  receipt_no VARCHAR(100) NOT NULL,
  company_key VARCHAR(64) NOT NULL,
  receipt_status VARCHAR(40) NOT NULL,
  old_values JSON NOT NULL,
  new_values JSON NOT NULL,
  changed_fields JSON NOT NULL,
  reason TEXT NOT NULL,
  edited_by_id BIGINT NULL,
  edited_by VARCHAR(255) NOT NULL,
  edited_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY IDX_ar_receipt_edit_history_receipt (receipt_id),
  KEY IDX_ar_receipt_edit_history_company_date (company_key, edited_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
