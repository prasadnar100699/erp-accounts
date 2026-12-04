-- Group-level JV history. One row represents one JV posted against the
-- merged STI group; it deliberately does not allocate that JV to invoices.
CREATE TABLE IF NOT EXISTS sti_payment_group_jv_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  group_id BIGINT UNSIGNED NOT NULL,
  journal_entry_id BIGINT UNSIGNED NOT NULL,
  voucher_number VARCHAR(100) NOT NULL,
  voucher_date DATE NOT NULL,
  fiscal_period_id BIGINT UNSIGNED NOT NULL,
  booked_amount DECIMAL(18,2) NOT NULL,
  narration VARCHAR(1000) NULL,
  entry_status VARCHAR(30) NOT NULL DEFAULT 'POSTED',
  posted_by BIGINT NULL,
  posted_by_name VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_sti_group_jv_audit_group_status (group_id, entry_status),
  KEY idx_sti_group_jv_audit_journal (journal_entry_id),
  CONSTRAINT fk_sti_group_jv_audit_group
    FOREIGN KEY (group_id) REFERENCES sti_payment_groups(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
