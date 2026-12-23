-- Adds support for the BIF 100 cash denomination.
-- Entity table: cash_handovers; entity column mapping: qty_100.

ALTER TABLE `cash_handovers`
  ADD COLUMN `qty_100` INT UNSIGNED NOT NULL DEFAULT 0
  AFTER `handed_over_to_name`;
