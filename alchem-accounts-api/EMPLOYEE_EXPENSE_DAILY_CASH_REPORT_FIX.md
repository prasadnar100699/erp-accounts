# Employee expense paid-status integration

## Backend changes
- Cashier confirmation for an approved cash-only employee advance/claim now creates an idempotent `cash_transactions` OUT row.
- The row is created in Accounts before HRMS is updated to PAID.
- Existing posted employee payment journals are linked only when balanced and when they credit the configured Cash-in-Hand ledger for the exact amount.
- Daily Cash Report merges employee cash-book rows with dedicated employee payment rows and deduplicates by source type + source id.
- Employee payment journal verification now requires a credited ASSET cash/bank/wallet ledger, preventing an expense-ledger credit from being mistaken for a cash outflow.

## Frontend changes
- STI Expenses page now has an `Employee Expenses (Paid)` tab for Accounts review.
- The tab reuses the cashier employee expense list in paid-only mode.
- The mark-paid confirmation copy reflects that the action writes to the Accounts cash book.

## Important behavior
- This cash-only confirmation does not create a second GL journal.
- Existing employee payments with incorrect journal direction are not linked to that journal. Their cash transaction can still be represented from the cashier's paid confirmation, but the journal must be corrected separately by Accounts.
- Existing already-paid HRMS records can be reconciled by calling the same confirm endpoint again; it creates a cash transaction only if one is missing.
- Bank transfer / IBB M Plus employee expenses are not part of this cash-only confirmation route.
