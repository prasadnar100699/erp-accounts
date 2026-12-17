# Daily Cash Report — Employee Expense Payment Integration

## What changed

- Employee claims and advances are now loaded from `employee_expense_payments` in the Accounts database.
- A payment is eligible only when `payment_status = 'PAID'`, `is_posted = 1`, the matching `employee_expense_accounting` row exists, and its linked `journal_entries` row is posted.
- The accounting link must match `payment_id`, `expense_kind`, `record_id`, `company_key`, and `payment_journal_entry_id`.
- The configured payment ledger is resolved through `chart_of_accounts.id = employee_expense_payments.ledger_account_id`.
- The payment journal must contain a credit on that configured ledger for the exact payment amount. This prevents treating an approval or a missing cash/bank credit as a disbursement.
- Journal debit/credit balance is checked. A matching posted cash/bank credit remains visible even if the journal is unbalanced, and the report returns a warning for Accounts review.
- Employee source rows from generic `cash_transactions` are excluded from current-period Cash Paid to prevent duplicate counting. Other cash-book outflows continue to use `cash_transactions`.
- Employee expense payments are grouped by HRMS Expense Master name. Claim allocation uses approved line amount when non-zero, otherwise the original BIF line amount; advance allocation uses its line amount.
- The existing React report already renders grouped expenses and API warnings, so its response contract and component layout remain compatible.
- The PDF now prints report warnings as well.

## Payment inclusion rules

- Only `CASH` and IBB M Plus / wallet modes are included in this physical cash report.
- Bank transfer payments are excluded from Cash Paid / physical cash totals.
- Employee advances are counted when disbursed. Subsequent claim/expense allocation does not create another cash outflow.
- Opening cash continues to use the historical cashier cash-book transactions, which are maintained by the employee expense cash-voucher flow. Current-period employee expenses are replaced by the dedicated payment-table source.

## Verification query

Run against `alchem_accounts_dev`:

```sql
SELECT
    p.id AS payment_id,
    p.expense_kind,
    p.record_id,
    p.voucher_number,
    p.amount,
    p.payment_mode,
    p.payment_status,
    p.is_posted,
    je.id AS journal_entry_id,
    je.date AS journal_date,
    je.is_posted AS journal_posted,
    p.ledger_account_id,
    coa.code AS ledger_code,
    coa.name AS ledger_name,
    COALESCE(cash_line.credit_amount, 0) AS cash_bank_credit,
    COALESCE(jtot.total_debit, 0) AS journal_debits,
    COALESCE(jtot.total_credit, 0) AS journal_credits,
    CASE
      WHEN ABS(COALESCE(jtot.total_debit, 0) - COALESCE(jtot.total_credit, 0)) < 0.01 THEN 'BALANCED'
      ELSE 'UNBALANCED'
    END AS journal_balance
FROM employee_expense_payments p
LEFT JOIN employee_expense_accounting ea
  ON ea.payment_id = p.id
 AND ea.expense_kind = p.expense_kind
 AND ea.record_id = p.record_id
 AND ea.company_key = p.company_key
 AND ea.payment_journal_entry_id = p.journal_entry_id
LEFT JOIN journal_entries je ON je.id = p.journal_entry_id
LEFT JOIN (
    SELECT journal_id, account_id, SUM(credit) AS credit_amount
    FROM journal_lines
    GROUP BY journal_id, account_id
) cash_line
  ON cash_line.journal_id = je.id
 AND cash_line.account_id = p.ledger_account_id
LEFT JOIN (
    SELECT journal_id, SUM(debit) AS total_debit, SUM(credit) AS total_credit
    FROM journal_lines
    GROUP BY journal_id
) jtot ON jtot.journal_id = je.id
LEFT JOIN chart_of_accounts coa ON coa.id = p.ledger_account_id
WHERE p.company_key = 4
ORDER BY je.date, p.id;
```

## Notes

- HRMS claim `payment_status` is not used as the source of truth for the cash report; the Accounts payment row and posted journal determine disbursement eligibility. HRMS status synchronization for records that remain `Pending` after Accounts posting is a separate consistency issue.
- One of the supplied test records (journal entry `34`, voucher `CP-000010-2026`) has a matching cash credit but an unbalanced journal. The report warns about this; Accounts should correct the journal rather than silently hiding the disbursement.
- Database credentials are not included in the delivered archives. Configure environment files separately on the target server.
