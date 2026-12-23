-- Run against alchem_user_inventory.
-- Event timestamp columns must preserve both date and time.
ALTER TABLE payment_waiting_list
  MODIFY COLUMN sent_to_bank_date DATETIME NULL,
  MODIFY COLUMN payment_date DATETIME NULL,
  MODIFY COLUMN swift_copy_updated_date DATETIME NULL;
