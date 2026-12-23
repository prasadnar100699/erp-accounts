-- Run this script with the Inventory database selected.
-- Adds only missing payment_waiting_list columns used by Agent and AP workflows.

SET @schema_name = DATABASE();

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @schema_name AND table_name = 'payment_waiting_list'
      AND column_name = 'sent_to_bank_date') = 0,
  'ALTER TABLE payment_waiting_list ADD COLUMN sent_to_bank_date DATE NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @schema_name AND table_name = 'payment_waiting_list'
      AND column_name = 'payment_date') = 0,
  'ALTER TABLE payment_waiting_list ADD COLUMN payment_date DATE NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @schema_name AND table_name = 'payment_waiting_list'
      AND column_name = 'swift_copy_id') = 0,
  'ALTER TABLE payment_waiting_list ADD COLUMN swift_copy_id VARCHAR(255) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @schema_name AND table_name = 'payment_waiting_list'
      AND column_name = 'swift_copy_updated_date') = 0,
  'ALTER TABLE payment_waiting_list ADD COLUMN swift_copy_updated_date DATE NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
