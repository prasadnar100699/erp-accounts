# AGENTS.md

Guidance for AI coding agents working in the Alchem Accounts repo. Read this before changing code.

Items marked **(verify)** were inferred from the code and not confirmed. Check them against `package.json` or the handover docs before relying on them.

## What this project is

Accounting system for Alchem (Burundi). Default currency is BIF. It covers general ledger, AP, AR, cashier, payables (importation expenses, DMC), employee expenses, STI (client commission) expenses, payroll, FX revaluation and reports.

## Repo layout

```
/
├── alchem-accounts-api/   NestJS + TypeORM backend
├── frontend/              React + Vite + TypeScript frontend
├── sql/                   SQL scripts
└── *.docx, PHASE_1_COMPLETE_PROJECT_DOCUMENTATION.md   handover and functional docs
```

Handover docs at the root explain business flows. Check them before changing posting or accounting behaviour.

### Backend
`alchem-accounts-api/src/modules/accounting/<module>/` is organised per feature:
`controllers/ dto/ interfaces/ repositories/ services/ <module>.module.ts`.

Main modules: `ap`, `ar`, `cashier`, `payables`, `employee-expense`, `sti`, `payroll`, `posting`, `voucher`, `general-ledger`, `coa`, `fx`, `reports`, `sync`, `audit`, `bank`, `bank-slip`, `payment-mode`.

### Frontend
`frontend/src/features/<feature>/` is organised as:
`api/ components/ hooks/ types/ utils/` plus top-level page components.

Shared code lives in `frontend/src/lib` (`api.ts`, `currencyFormatting.ts`, `pdfPrintPreview.ts`) and `frontend/src/context` (Auth, Company, FiscalPeriod, Theme).

## Stack

- **Frontend:** React, TypeScript, Vite, Ant Design (compact `size="small"` UI), Tailwind, TanStack Query (newer features), dayjs, axios via `@/lib/api`. Path alias `@/` maps to `frontend/src`.
- **Backend:** NestJS, TypeORM, MySQL, class-validator DTOs, pdfkit for PDFs.
- **Env:** Windows with Git Bash (MINGW64). Use forward slashes in commands.

## Commands (verify)

Run these from the relevant folder and confirm the script names in `package.json`.

```bash
# frontend/
npm install
npm run dev        # Vite dev server
npm run build

# alchem-accounts-api/
npm install
npm run start:dev  # Nest watch mode
npm run build
npm test
```

Always run a type check or build for the side you changed before calling a task done. Don't claim something works if you haven't run it.

## Database rules (important)

The backend talks to several MySQL databases through separate TypeORM data sources:

| Data source | Injection | Contents |
|---|---|---|
| default (Accounts) | `@InjectDataSource()` | journals, GL, `cash_transactions`, `sti_expense_details`, payments, accounting tables |
| `sales` | `@InjectDataSource('sales')` | `sales_head`, `sti_invoice`, `client_master` |
| `inventory` | `@InjectDataSource('inventory')` | purchase expenses, DMC, shipments, and HRMS tables (queried via this connection) |
| `users` | `@InjectDataSource('users')` | users, currency master, banks, documents, departments |

1. **One database connection per SQL statement.** Never join across data sources. Query each DB separately and merge in JavaScript. Existing code states this rule in comments.
2. Cross-DB schema names come from env vars: `INVENTORY_DB_NAME`, `USER_DB_NAME`, `HRMS_DB_NAME`. Don't hardcode them.
3. User names are resolved with `fetchUserNames` from `common/utils/user-key.util.ts`.
4. Anything that writes to more than one table (journal, cash book, source record) must run in a single transaction (`QueryRunner` or `dataSource.transaction`). Follow `cash-sales-receive.service.ts` as the model.
5. Schema changes go in `src/database/migrations/` with a timestamp prefix (`YYYYMMDDHHmmss-name.sql|ts`). Never edit an applied migration.

## Accounting and posting rules

- Journals are created only through `EventPostingService.postEvent(eventCode, context, queryRunner)`. Don't write journal rows by hand.
- Event codes and mappings are seeded from `src/database/config/accounting/*.json`. A new posting flow needs a seeded event and mapping.
- Debits must equal credits, and a fiscal period must be open. Frontend modals validate balance, and the backend must too.
- Do not change posting amounts, voucher numbering or ledger resolution without understanding the functional flow doc.

## Cashier module conventions

- Every cash movement is a row in `cash_transactions`:
  - `direction`: `IN` (receipt) or `OUT` (payment)
  - `source_type`: `SI_EXPENSE`, `PURCHASE_EXPENSE`, `DMC`, `EMPLOYEE_ADVANCE`, `EMPLOYEE_CLAIM`, `CASH_SALES_INVOICE`, `AR_RECEIPT`, `PAYROLL`
  - No payee name column. Party names are resolved from the source records (`CashTransactionRepository.resolveParties`).
- The unified row shape is `CashVoucherRow` (frontend) and `CashVoucherItemDto` (backend). Keep them in sync, and build backend rows with `baseItem()`.
- Statuses: `PAID` / `UNPAID` for payments, `RECEIVED` / `NOT_RECEIVED` for receipts.
- STI cash payments can be merged: `sti_payment_groups` and `sti_payment_group_items` hold the history, and one `cash_transactions` row is linked to the group.
- Payment modes (`CASH`, `BANK`, `CHEQUE`, `WALLET`) are rule-checked by `PaymentModeRulesService`. Non-auto-post modes (cheques) stay pending until Accounts approves them.
- `src/src/modules/accounting/cashier/services/` is an empty stray folder. Don't put code there.

## Date and currency conventions

- **API dates are `YYYY-MM-DD`.** Display format is `DD/MM/YYYY`.
- Date range filters are mandatory (not clearable) and default to today. Use:
  - Cashier: `features/cashier/components/CashierDateRangeFilter.tsx`
  - Payables: `features/payables/purchase-expense/components/DateRangeFilter.tsx`
- Backend range filters must compare whole days: `DATE(col) >= ?` and `DATE(col) <= ?`. A bare `col <= '2026-12-02'` drops rows later that day.
- Validate date query params with `@Matches(/^\d{4}-\d{2}-\d{2}$/)` in DTOs.
- When converting MySQL dates to strings, use local date parts (see `toYmd` in `cash-voucher.repository.ts`). `toISOString()` shifts the day in timezones ahead of UTC.
- Format money with `formatCurrency` / `formatAmount` (`@/lib/currencyFormatting`). Don't hand-roll number formatting. Use `getDefaultCurrencyCode()` rather than hardcoding `'BIF'` on the frontend.

## Frontend conventions

- Server state uses TanStack Query. Cashier query keys start with `['cashier', ...]`, and mutations invalidate `['cashier']`.
- Search inputs are debounced about 400 ms, and pagination resets to page 1 when any filter changes.
- Tables use `size="small"` inside the compact `ConfigProvider` theme used in existing pages. Copy the pattern from `CashDesk.tsx` instead of inventing a new layout.
- Payables pages use older `useState` + `useEffect` hooks, not TanStack Query. Match the style of the module you're editing.
- PDF printing goes through `printCash*VoucherPdf` helpers or `openPdfPrintPreview`. They open the window first (pop-up blocker) and then load the blob.
- Don't use `localStorage` for business data. It's only used for `user`, `current_fiscal_period_id`, and the handover float.
- Remove debug `console.log` calls from code you touch. `purchaseExpenseApi.ts` currently logs raw rows.

## Backend conventions

- Controllers use `@UseGuards(JwtAuthGuard)` and `@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))`. Every query param needs a DTO decorator, or `whitelist` strips it silently.
- Resolve the acting user with `CashierService.resolveActor(user)`. Don't trust a user id from the body.
- Services catch unknown errors and rethrow `HttpException`. Let `HttpException` subclasses pass through untouched.
- Cash receipts trigger the external STI service **after** commit and best-effort. Never put external HTTP calls inside the DB transaction.
- Use parameterised queries (`?` placeholders). Never interpolate user input into SQL. The only interpolated values are DB names from env.

## Things to avoid

- Don't edit `dist/`, `node_modules/`, or `frontend/dist/`.
- Treat `frontend/src/features/settings-backup/` as dead backup code. Don't import from it or extend it. Work in `features/settings/`.
- Don't add dependencies without a clear reason.
- Don't commit `.env` files or credentials.
- Don't rewrite whole files for small changes. Keep diffs minimal and follow nearby code style.

## Definition of done

1. The change builds or type-checks on the side you touched.
2. New endpoints have DTO validation and auth.
3. Multi-table writes are transactional.
4. List endpoints accept the same filters the UI sends. Check the query param names on both sides.
5. You say what you ran and what you didn't.