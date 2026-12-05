# Sales Credit Note: Zero-Journal-Until-Payment

## Scope
This change is limited to the Sales Credit Note Direct Payment + Cashier Payee path. Other Sales Credit Note modes and other modules retain their existing posting behavior.

## Lifecycle
1. Accounts creates a Direct Payment Credit Note with `refund.cashier_payee = true`.
2. The API saves the complete accounting line payload, payment mode, selected ledger/bank details, company/customer/credit-note references, narration, reference and other request metadata in `sales_credit_note_refunds`.
3. No `journal_entries`, `journal_lines`, or `general_ledger_entries` rows are created for this pending request.
4. Cashier enters only receiver name and narration.
5. On payment, the API posts **exactly the accounting lines saved by Accounts**. It does not append synthetic refund/settlement lines, resolve a replacement ledger, or accept a new ledger selection from Cashier.
6. The API creates the operational cash transaction, writes the AR sub-ledger entries, records the actual payment date in the journal/GL posting flow, and marks the refund PAID in the same DB transaction.

## Database migration
Run:
`database/migrations/20261205_sales_credit_note_zero_journal_until_payment.sql`

The migration:
- makes `cn_journal_entry_id` nullable;
- adds pending accounting payload columns;
- migrates and removes only old PENDING Cashier Payee journal drafts that are unposted and have no GL entries.
Posted journals and journals with GL entries are not deleted.

## Deployment
1. Back up the database.
2. Apply the SQL migration if it has not already been applied.
3. Deploy the API source.
4. Build and restart the API.
5. Test a new Sales Credit Note with Cashier Payee enabled:
   - before Cashier payment: refund PENDING, `cn_journal_entry_id` NULL, no journal or GL rows for that request;
   - after Cashier payment: refund PAID, journal ID populated, exact saved accounting lines posted, GL rows created.
6. Test Cashier Payee disabled to confirm immediate posting remains unchanged.

## Existing pending refunds
Existing pending records with `pending_journal_lines` already populated can be paid using this updated flow. No ledger remapping or new refund-payable account is required for this change. For example, refund ID 5 will post its saved lines (account 5 credit and account 31 debit) as they were saved, without adding another debit/credit pair or rejecting the same-ledger condition.

## Validation notes
The modified TypeScript files passed TypeScript transpile/syntax checks. A full project build and live database test were not run in this environment.
