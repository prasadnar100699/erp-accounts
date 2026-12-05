USE salesdb;

ALTER TABLE credit_note
    ADD COLUMN accounting_posted TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN journal_entry_id BIGINT NULL,
    ADD COLUMN accounting_posted_at DATETIME NULL;

CREATE INDEX idx_credit_note_accounting_status
    ON credit_note (approval_status, accounting_posted);



    