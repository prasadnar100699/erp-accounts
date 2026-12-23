-- Sales Credit Note accounting sync metadata.
-- Run this migration against the SALES database (salesdb), not the Accounts DB.
-- These columns are required by CreditNoteRepository.markPosted/markFailed
-- and the pending-credit-note queries in the Accounts API.
ALTER TABLE credit_note
  ADD COLUMN accounting_posted TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN accounting_posted_at DATETIME NULL,
  ADD COLUMN journal_entry_id BIGINT NULL;
