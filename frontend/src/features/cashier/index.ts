// src/features/cashier/index.ts
// Cashier module = 2 pages only.
export { default as CashDesk } from './CashDesk';       // all cash sales receive / cash payment entries
export { default as CashHistory } from './CashHistory'; // cash transaction history
export { default as CashExpenses } from './CashExpenses'; // All Cash Expense (employee advances + claims)