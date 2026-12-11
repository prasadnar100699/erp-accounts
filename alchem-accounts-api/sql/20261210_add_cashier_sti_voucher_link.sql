-- Upgrade an existing STI cashier group table before deploying this release.
-- Fresh installs should use 20261210_create_sti_cashier_payment_groups.sql instead.
ALTER TABLE sti_cashier_payment_groups
  ADD COLUMN voucher_journal_id BIGINT NULL,
  ADD COLUMN voucher_number VARCHAR(60) NULL,
  ADD COLUMN voucher_posted_at DATETIME NULL,
  ADD COLUMN voucher_posted_by BIGINT NULL,
  ADD COLUMN voucher_posted_by_name VARCHAR(255) NULL,
  ADD UNIQUE KEY uq_sti_cashier_group_voucher_journal (voucher_journal_id);
