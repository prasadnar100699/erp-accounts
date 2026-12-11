# Inventory Posting Center UI changes

The Inventory Transactions tab now contains nested views for:
- All Transactions
- Opening Stock
- Stock Adjustments
- Supplier Material Returns

Each category has its own transaction count and filtered queue. The category summary cards show total, pending, posted, and failed counts. The batch-post action is scoped to the selected category; the All Transactions view posts the next mixed batch. The Posting Date selector is shared across categories and continues to be sent to the existing inventory posting API.

The Accounts DB posting history remains visible below the queue and includes source date, posting date, status, voucher, attempts, and last error.

No backend API contract was changed. The frontend build was not run in this environment because dependencies are not installed in this extracted project.
