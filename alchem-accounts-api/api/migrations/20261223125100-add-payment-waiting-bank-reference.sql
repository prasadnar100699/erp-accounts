-- Run against the Inventory database configured by INVENTORY_DB_NAME.
-- AP payment completion mirrors the bank reference to payment_waiting_list.

SET @schema_name = DATABASE();

SET @ddl = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @schema_name
      AND table_name = 'payment_waiting_list'
      AND column_name = 'bank_reference_no') = 0,
  'ALTER TABLE payment_waiting_list ADD COLUMN bank_reference_no VARCHAR(255) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
