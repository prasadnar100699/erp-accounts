CREATE TABLE IF NOT EXISTS sti_payment_group_jv_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  group_id INT NOT NULL,
  journal_entry_id BIGINT NOT NULL,
  voucher_number VARCHAR(100) NULL,
  voucher_date DATE NOT NULL,
  fiscal_period_id BIGINT NOT NULL,
  booked_amount DECIMAL(18,2) NOT NULL,
  narration TEXT NULL,
  entry_status VARCHAR(20) NOT NULL DEFAULT 'POSTED',
  posted_by BIGINT NULL,
  posted_by_name VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sti_group_jv_group_journal (group_id, journal_entry_id),
  KEY ix_sti_group_jv_status (group_id, entry_status),
  KEY ix_sti_group_jv_date (voucher_date)
);

INSERT IGNORE INTO sti_payment_group_jv_audit (
  group_id,
  journal_entry_id,
  voucher_number,
  voucher_date,
  fiscal_period_id,
  booked_amount,
  narration,
  entry_status,
  posted_by,
  posted_by_name,
  created_at
)
SELECT
  i.group_id,
  a.journal_entry_id,
  MAX(a.voucher_number),
  MAX(a.voucher_date),
  MAX(a.fiscal_period_id),
  SUM(a.booked_amount),
  MAX(a.narration),
  MAX(a.entry_status),
  MAX(a.posted_by),
  MAX(a.posted_by_name),
  MIN(a.created_at)
FROM sti_payment_group_items i
JOIN sti_expense_entries_audit a
  ON a.reference_type = 'STI_GROUP_ITEM'
 AND a.reference_id = i.id
GROUP BY i.group_id, a.journal_entry_id
HAVING COUNT(DISTINCT a.entry_status) = 1
   AND COUNT(DISTINCT a.voucher_date) = 1
   AND COUNT(DISTINCT a.fiscal_period_id) = 1
   AND COUNT(DISTINCT a.voucher_number) <= 1
   AND COUNT(DISTINCT a.narration) <= 1
   AND COUNT(DISTINCT a.posted_by) <= 1
   AND COUNT(DISTINCT a.posted_by_name) <= 1;
