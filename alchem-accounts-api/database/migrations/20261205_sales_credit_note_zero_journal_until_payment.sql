-- Zero-journal-until-payment lifecycle for Sales Credit Note Cashier Payee only.
-- Apply this migration before deploying the updated API.
ALTER TABLE sales_credit_note_refunds
  MODIFY COLUMN cn_journal_entry_id BIGINT NULL,
  ADD COLUMN pending_journal_lines JSON NULL AFTER refund_account_id,
  ADD COLUMN pending_journal_date DATE NULL AFTER pending_journal_lines,
  ADD COLUMN pending_journal_narration VARCHAR(500) NULL AFTER pending_journal_date,
  ADD COLUMN pending_reference_no VARCHAR(100) NULL AFTER pending_journal_narration;

-- Preserve any already-created, still-unposted Cashier Payee CNV draft lines
-- before removing those draft journal records. Posted journals or journals
-- that already have GL entries are deliberately left untouched.
UPDATE sales_credit_note_refunds r
JOIN journal_entries je ON je.id = r.cn_journal_entry_id
SET
  r.pending_journal_lines = (
    SELECT JSON_ARRAYAGG(JSON_OBJECT(
      'accountId', jl.account_id,
      'debit', jl.debit,
      'credit', jl.credit,
      'narration', jl.line_description
    ))
    FROM journal_lines jl
    WHERE jl.journal_id = je.id
  ),
  r.pending_journal_date = je.date,
  r.pending_journal_narration = je.description,
  r.pending_reference_no = COALESCE(je.reference_number, r.credit_note_no)
WHERE r.cashier_payee = 1
  AND r.status = 'PENDING'
  AND je.is_posted = 0
  AND NOT EXISTS (
    SELECT 1
    FROM general_ledger_entries gle
    WHERE gle.journal_entry_id = je.id
  );

CREATE TEMPORARY TABLE tmp_cn_cashier_unposted_journals AS
SELECT je.id
FROM sales_credit_note_refunds r
JOIN journal_entries je ON je.id = r.cn_journal_entry_id
WHERE r.cashier_payee = 1
  AND r.status = 'PENDING'
  AND r.pending_journal_lines IS NOT NULL
  AND je.is_posted = 0
  AND NOT EXISTS (
    SELECT 1
    FROM general_ledger_entries gle
    WHERE gle.journal_entry_id = je.id
  );

UPDATE sales_credit_note_refunds r
JOIN tmp_cn_cashier_unposted_journals t ON t.id = r.cn_journal_entry_id
SET r.cn_journal_entry_id = NULL;

DELETE jl
FROM journal_lines jl
JOIN tmp_cn_cashier_unposted_journals t ON t.id = jl.journal_id;

DELETE je
FROM journal_entries je
JOIN tmp_cn_cashier_unposted_journals t ON t.id = je.id;

DROP TEMPORARY TABLE tmp_cn_cashier_unposted_journals;
