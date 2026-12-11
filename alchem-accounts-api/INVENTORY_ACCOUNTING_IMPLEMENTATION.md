# Inventory accounting integration

## Included transactions

- Opening Stock: approved `opening_stock` rows with `type = IN`.
- Stock Adjustment: rows with `status = 3`; `IN` and `OUT` route to separate accounting events. Adjustment type `14` (`transfer out`) is excluded because an internal transfer must not be expensed as a stock loss.
- Supplier Material Return: rows with `status = 3` and `stock_reflected = 1`. Status-3 rows with `stock_reflected` NULL are saved as `BLOCKED` in Accounts DB history and cannot be posted until inventory reflects the return.

The current inventory data supplied showed Stock Adjustment status `3` for all rows. This implementation treats `3` as approved. Confirm this against the inventory status master before production rollout.

## Posting events and COA

The accounting event and mapping seed files now include:

| Event | Debit | Credit |
|---|---|---|
| `OPENING_STOCK` | 1161 Stock-in-Hand | 3110 Opening Balance Clearing |
| `STOCK_ADJUSTMENT_IN` | 1161 Stock-in-Hand | 4120 Inventory Adjustment Gain |
| `STOCK_ADJUSTMENT_OUT` | 5160 Inventory Adjustment Loss | 1161 Stock-in-Hand |
| `PURCHASE_MATERIAL_RETURN` | Supplier control ledger | 1161 Stock-in-Hand + 1210 Input TVA reversal |

New COA accounts are included in the COA seed JSON: 3110, 4120 and 5160. Existing `DEBIT_NOTE` mappings are not changed.

## Accounts DB history

`inventory_accounting_posting_history` is created lazily by the API. The DDL is also provided at `sql/inventory_accounting_posting_history.sql`.

The table stores source type/id, source reference/date, company/supplier, amount, narration, event code, posting status, journal/voucher IDs, attempts, last error and a JSON source snapshot. A unique key on `(source_type, source_id)` makes discovery idempotent. The posting engine separately performs its journal duplicate check.

## API routes

- `GET /api/v1/accounting/sync/inventory/queue`
- `POST /api/v1/accounting/sync/inventory/post/pending`
- `POST /api/v1/accounting/sync/inventory/:sourceType/:sourceId`
- `GET /api/v1/accounting/sync/inventory/history?skip=0&limit=50&sourceType=...&status=...`

Supported source types: `OPENING_STOCK`, `STOCK_ADJUSTMENT`, `SUPPLIER_MATERIAL_RETURN`.

## Deployment

1. Deploy the updated Accounts API and frontend.
2. Run the existing database seed process so the new COA accounts, accounting events and event mappings are applied. The mapping seeder rebuilds the mapping-line table from the JSON seed, so deploy the complete updated mapping file rather than manually adding only the four new events.
3. Ensure the inventory and default Accounts DB connections are configured in the API.
4. Verify that supplier ledger mappings exist for suppliers involved in material returns.
5. Open Accounting Posting Center → Inventory Transactions. Review the queue and narration before posting. Start with a small controlled set, reconcile journal and GL, then run the remaining opening-stock records.

## Important operational notes

- Opening stock is row-based in the supplied schema and is therefore posted one source row at a time. The Accounts DB history records each row independently.
- Stock adjustments are aggregated to one journal per adjustment header using the sum of its detail amounts (falling back to header `gross_amount`).
- Supplier returns are posted only after stock is reflected. A NULL `stock_reflected` value is blocked, not treated as success.
- The service uses `company_id = Number(company_key) || 1`, matching the existing purchase-sync convention in this codebase. Validate this convention for every company before posting in a multi-company production environment.
- All journal line descriptions for these inventory events use the source transaction narration. Existing non-inventory mapping-line descriptions retain their current behavior.
- A missing/inactive accounting event or mapping, missing supplier control ledger, or unbalanced journal is recorded as `FAILED`; the service does not fabricate a balancing line.
