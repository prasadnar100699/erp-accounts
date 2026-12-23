# Foreign Currency Settlement Implementation

## Database migration

Run `database/migrations/20261223_create_foreign_currency_payment_details.sql` against the Accounts database before deploying the API. The migration creates the transaction-level settlement history table and changes the Supplier Payment / Agent Payment mapping source fields to distinct carrying-value and cash-value amounts.

## Required dynamic accounting configuration

Open **Accounting → Events / Event Mappings** and configure both `SUPPLIER_PAYMENT` and `AGENT_PAYMENT`:

| Sequence | Entry | Source field | Account configuration |
|---:|---|---|---|
| 10 | DEBIT | `carrying_local_amount` | Dynamic supplier/agent payable ledger (`supplier_ledger`) |
| 20 | CREDIT | `payment_local_amount` | Dynamic bank ledger (`bank_ledger`) |
| 30 | DEBIT | `realized_fx_loss_amount` | Select the company's realized FX loss expense ledger |
| 40 | CREDIT | `realized_fx_gain_amount` | Select the company's realized FX gain income ledger |

The migration intentionally creates sequences 30 and 40 without a COA ID. Select the correct company ledger for each in the existing mapping screen. Do not create hardcoded COA IDs in code. The journal builder skips zero-value lines and rejects a non-zero line without a configured account.

## Settlement behavior

- Supplier settlement is recorded when AP payment completion succeeds.
- International agent settlement is recorded when the bank transfer is confirmed.
- Agent payments that are posted immediately are settled in the same posting transaction.
- Each payment/installment gets one immutable row in `foreign_currency_payment_details`.
- Partial payments reduce the foreign-currency outstanding and local carrying value proportionally. The remaining carrying value uses `book_value` after any revaluation, or the stored base carrying value / invoice rate when no revaluation exists.
- Realized FX is `payment_local_amount - carrying_local_amount`: positive is loss (debit); negative is gain (credit).
- The payment-date FX rate can be supplied at confirmation. If omitted, the API resolves the rate for the actual payment date and only falls back to the stored voucher rate when no dated rate is available.
- The existing `FX_REVALUATION` workflow remains separate for unrealized FX.

## Reporting

`GET /api/v1/fx/settlements` returns foreign-currency settlement rows and summary totals. Supported query parameters: `from_date`, `to_date`, `transaction_type` (`SUPPLIER` / `AGENT`), `currency`, `party_id`, `company_key`, `status`, and `invoice_number`.

Frontend report: `/reports/foreign-currency-payments`.
