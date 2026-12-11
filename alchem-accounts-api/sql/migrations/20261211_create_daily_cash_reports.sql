-- Daily Cash Report snapshots. Run once after confirming the tables do not exist.
-- The handover and report are created in one application transaction.

CREATE TABLE IF NOT EXISTS `daily_cash_reports` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `report_no` VARCHAR(40) NOT NULL,
  `handover_id` BIGINT UNSIGNED NOT NULL,
  `company_key` INT NOT NULL,
  `report_date` DATE NOT NULL,
  `cashier_key` INT NOT NULL,
  `cashier_name` VARCHAR(150) NOT NULL,
  `handed_over_to_key` INT NULL,
  `handed_over_to_name` VARCHAR(150) NOT NULL,
  `opening_cash` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `cash_received` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `cash_paid` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `today_cash` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `total_before` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `actual_cash` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `handover_amount` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `cash_difference` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `currency_code` CHAR(3) NOT NULL DEFAULT 'BIF',
  `status` VARCHAR(12) NOT NULL DEFAULT 'GENERATED',
  `remarks` VARCHAR(500) NULL,
  `generated_by` INT NOT NULL,
  `generated_at` DATETIME NOT NULL,
  `cancelled_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_daily_cash_report_no` (`report_no`),
  UNIQUE KEY `uq_daily_cash_report_handover` (`handover_id`),
  KEY `idx_daily_cash_report_company_date` (`company_key`, `report_date`),
  KEY `idx_daily_cash_report_cashier_date` (`cashier_key`, `report_date`),
  CONSTRAINT `fk_daily_cash_report_handover`
    FOREIGN KEY (`handover_id`) REFERENCES `cash_handovers` (`id`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `daily_cash_report_lines` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `report_id` BIGINT UNSIGNED NOT NULL,
  `cash_transaction_id` BIGINT UNSIGNED NOT NULL,
  `transaction_direction` VARCHAR(3) NOT NULL,
  `source_type` VARCHAR(50) NOT NULL,
  `source_id` BIGINT NULL,
  `source_ref` VARCHAR(100) NULL,
  `transaction_date` DATETIME NOT NULL,
  `amount` DECIMAL(18,2) NOT NULL DEFAULT 0,
  `currency_code` CHAR(3) NOT NULL DEFAULT 'BIF',
  `narration` TEXT NULL,
  `receiver_name` VARCHAR(255) NULL,
  `voucher_number` VARCHAR(50) NULL,
  `payment_mode_name` VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_daily_cash_report_transaction` (`report_id`, `cash_transaction_id`),
  KEY `idx_daily_cash_report_lines_transaction` (`cash_transaction_id`),
  CONSTRAINT `fk_daily_cash_report_line_header`
    FOREIGN KEY (`report_id`) REFERENCES `daily_cash_reports` (`id`)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Backfill reports for handovers that were already submitted before this feature.
-- INSERT IGNORE plus the unique handover_id key makes this safe to re-run.
INSERT IGNORE INTO `daily_cash_reports`
  (`report_no`, `handover_id`, `company_key`, `report_date`, `cashier_key`, `cashier_name`,
   `handed_over_to_key`, `handed_over_to_name`, `opening_cash`, `cash_received`, `cash_paid`,
   `today_cash`, `total_before`, `actual_cash`, `handover_amount`, `cash_difference`,
   `currency_code`, `status`, `remarks`, `generated_by`, `generated_at`, `cancelled_at`)
SELECT
  CONCAT('DCR-', DATE_FORMAT(h.handover_date, '%Y%m%d'), '-', LPAD(h.id, 6, '0')),
  h.id, h.company_key, h.handover_date, h.cashier_key, h.cashier_name,
  h.handed_over_to_key, h.handed_over_to_name, h.opening_cash,
  (SELECT COALESCE(SUM(CASE WHEN ct.direction = 'IN' THEN COALESCE(ct.local_amount, ct.amount) ELSE 0 END), 0)
   FROM cash_transactions ct
   WHERE (ct.company_key = h.company_key OR ct.company_key IS NULL)
     AND ct.status <> 'CANCELLED' AND COALESCE(ct.local_currency, 'BIF') = 'BIF'
     AND (ct.payment_mode_id IS NULL OR ct.payment_mode_id IN
       (SELECT pm.id FROM payment_mode pm WHERE UPPER(pm.category) = 'CASH' OR UPPER(pm.code) = 'CASH' OR LOWER(TRIM(pm.name)) = 'cash'))
     AND ct.payment_date >= h.handover_date AND ct.payment_date < DATE_ADD(h.handover_date, INTERVAL 1 DAY)),
  (SELECT COALESCE(SUM(CASE WHEN ct.direction = 'OUT' THEN COALESCE(ct.local_amount, ct.amount) ELSE 0 END), 0)
   FROM cash_transactions ct
   WHERE (ct.company_key = h.company_key OR ct.company_key IS NULL)
     AND ct.status <> 'CANCELLED' AND COALESCE(ct.local_currency, 'BIF') = 'BIF'
     AND (ct.payment_mode_id IS NULL OR ct.payment_mode_id IN
       (SELECT pm.id FROM payment_mode pm WHERE UPPER(pm.category) = 'CASH' OR UPPER(pm.code) = 'CASH' OR LOWER(TRIM(pm.name)) = 'cash'))
     AND ct.payment_date >= h.handover_date AND ct.payment_date < DATE_ADD(h.handover_date, INTERVAL 1 DAY)),
  h.today_cash, h.total_before, h.total_before, h.handover_amount,
  (h.total_before - h.handover_amount), 'BIF',
  CASE WHEN h.status = 'CANCELLED' THEN 'CANCELLED' ELSE 'GENERATED' END,
  h.remarks, h.cashier_key, h.created_at, h.cancelled_at
FROM cash_handovers h;

-- Snapshot the cash transactions for the backfilled reports.
INSERT IGNORE INTO `daily_cash_report_lines`
  (`report_id`, `cash_transaction_id`, `transaction_direction`, `source_type`, `source_id`,
   `source_ref`, `transaction_date`, `amount`, `currency_code`, `narration`, `receiver_name`,
   `voucher_number`, `payment_mode_name`)
SELECT r.id, ct.id, ct.direction, ct.source_type, ct.source_id, ct.source_ref,
       ct.payment_date, COALESCE(ct.local_amount, ct.amount),
       COALESCE(ct.local_currency, ct.currency_code, 'BIF'), ct.narration,
       ct.receiver_name, ct.voucher_number, pm.name
FROM daily_cash_reports r
JOIN cash_handovers h ON h.id = r.handover_id
JOIN cash_transactions ct
  ON (ct.company_key = h.company_key OR ct.company_key IS NULL)
 AND ct.payment_date >= h.handover_date
 AND ct.payment_date < DATE_ADD(h.handover_date, INTERVAL 1 DAY)
LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id
WHERE ct.status <> 'CANCELLED'
  AND COALESCE(ct.local_currency, 'BIF') = 'BIF'
  AND (ct.payment_mode_id IS NULL OR ct.payment_mode_id IN
    (SELECT pmi.id FROM payment_mode pmi WHERE UPPER(pmi.category) = 'CASH' OR UPPER(pmi.code) = 'CASH' OR LOWER(TRIM(pmi.name)) = 'cash'));
