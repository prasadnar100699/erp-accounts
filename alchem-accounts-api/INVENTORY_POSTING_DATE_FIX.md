# Inventory accounting posting-date fix

Inventory posting endpoints require an explicit `postingDate` query parameter in `YYYY-MM-DD` format.

Examples:
- POST `/accounting/sync/inventory/OPENING_STOCK/1?postingDate=2026-12-08`
- POST `/accounting/sync/inventory/post/pending?limit=100&postingDate=2026-12-08`

The selected accounting date is passed as `PostingContext.posting_date`.
`JournalBuilderService` uses it for `journal_entries.date` and voucher-number period selection.
`PostingService.postJournalWithManager` derives every `general_ledger_entries.posting_date` from the saved journal date.

The original inventory date remains in posting history as `source_date`.
The API now rejects inventory posting requests with a missing postingDate rather than silently falling back to the source transaction date or server date.

After replacing the backend source:
1. Run `npm ci` (if needed).
2. Run `npm run build`.
3. Restart the production process that runs `node dist/main.js`.
4. Confirm the deployed process is using the newly built `dist` output.
5. Test one inventory record and verify `journal_entries.date` and all related GL `posting_date` values match.
