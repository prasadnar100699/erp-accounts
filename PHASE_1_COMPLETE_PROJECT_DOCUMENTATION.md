# Alchem Accounts - Complete Project Documentation

> **Phase 1 source-of-truth note**: This document was generated from the checked-in TypeScript/React source, configuration, seed files, `reset.txt`, and the three supplied DOCX handovers. No `accounts.sql` file exists anywhere in the workspace at the time of analysis. Entity decorators are therefore used only to document application mappings; SQL datatype lengths/precision, nullability, defaults, indexes, and foreign-key enforcement are **NOT VERIFIED FROM AVAILABLE SOURCE**. No credentials or secret values are reproduced.

## 1. Document Purpose

abcd

This is an implementation handover for maintainers, architects, database engineers, and future analysis agents. It describes verified behavior, identifies documentation/code gaps, and labels unsupported conclusions. Source paths use workspace-relative links.

Evidence labels:

- **IMPLEMENTED**: directly observed in source.
- **IMPLEMENTED / NOT DOCUMENTED**: observed in source but not established by the handovers.
- **DOCUMENTED BUT NOT CONFIRMED IN CODE**: claimed by a handover but no matching implementation was found.
- **NOT VERIFIED FROM AVAILABLE SOURCE**: the required source artifact or executable evidence is absent.

## 2. Project Overview

Alchem Accounts is a NestJS/TypeScript accounting application with a React/Vite frontend. The backend coordinates accounting setup, operational synchronization, double-entry posting, AR, AP, banking, FX, expenses, cashier workflows, audit, and reports. It uses TypeORM against multiple database connections, including the Accounts database and integration connections to external Users, Sales, and Inventory domains.

The repository contains approximately 441 backend TypeScript files, 174 frontend source files, 30 backend controllers, 41 services, 46 repositories, and 61 entity declarations. Counts are inventory observations, not a database-table count.

## 3. Executive Architecture Summary

```mermaid
flowchart TD
  U[User] --> F[React/Vite frontend]
  F --> A[Axios API client]
  A --> C[NestJS controllers]
  C --> S[Application services]
  S --> R[Repositories / TypeORM]
  R --> DB[(Accounts DB)]
  S --> US[Users DB / User Service]
  S --> SS[Sales DB / Sales Service]
  S --> IS[Inventory DB / Purchase Service]
  S --> FX[FX provider or configured FX source]
  S --> FS[File storage: slips, proofs, receipts]
```

The normal direction is frontend to backend. Backend integrations are synchronous HTTP/database calls in the observed code; no queue/worker implementation was found. Exact retry and timeout policy is not consistently established and is marked below.

## 4. System Architecture

### Runtime entry points

- Backend: [alchem-accounts-api/src/main.ts](alchem-accounts-api/src/main.ts)
- Root module: [alchem-accounts-api/src/app.module.ts](alchem-accounts-api/src/app.module.ts)
- Frontend: [frontend/src/main.tsx](frontend/src/main.tsx)
- Frontend route composition: [frontend/src/app/App.tsx](frontend/src/app/App.tsx)

`main.ts` creates the database if necessary before Nest startup, applies the `api/v1` prefix by default, enables permissive CORS (`origin: '*'`, credentials enabled), installs a global transforming/whitelisting `ValidationPipe`, exposes Swagger at `/api/docs`, sets a default port of `8282`, and adds cache-control behavior. It also redirects duplicate URL slashes with HTTP 301.

### Backend module graph

`AccountingModule` composes COA, currencies, general ledger, voucher, fiscal period, posting, synchronization, AR, AP, payment mode, bank, payables, FX, reports, audit, company, accounting events, expense, and cashier modules. Root `AppModule` also imports authentication, health, database bootstrap, and HTTP support.

```mermaid
flowchart LR
  App[AppModule] --> Auth[AuthModule]
  App --> Accounting[AccountingModule]
  App --> Bootstrap[DatabaseBootstrapModule]
  App --> Health[HealthModule]
  Accounting --> Setup[COA / Currency / Company / Fiscal Period]
  Accounting --> Engine[Events / Posting / Voucher / GL]
  Accounting --> Ops[Sales / Purchase / Agent Sync]
  Accounting --> Ledgers[AR / AP / Bank / Payables]
  Accounting --> Support[FX / Expense / Cashier / Audit / Reports]
```

## 5. External Systems and Integrations

| Integration | Direction and mechanism | Observed data | Failure/transaction behavior |
|---|---|---|---|
| User service | Accounts calls `USER_SERVICE_URL` through `UserServiceClient.signin()` | Credentials/sign-in response; user identity | Synchronous. Exact retry/timeout policy is NOT VERIFIED. |
| Users DB | Accounts directly queries user/company tables in `AuthService.resolveCompany()` | `users`, `company_master`, and related bank master data | Separate connection; no distributed transaction observed. |
| Sales DB | Sync services read `sales_head`, `client_master`, `client_contact_details`, `commercial_invoice`, `commercial_invoice_details`; may update posting flags | Sales invoice/customer source data | `SalesSyncService` uses QueryRunner transactions for Accounts-side posting; cross-database atomicity is NOT VERIFIED. |
| Inventory/Purchase DB | Purchase and agent sync reads `supplier_master`, `payment_waiting_list`, `supporting_accounts`, `sti_invoice`, `bank_details` | Suppliers, commercial invoices, waiting-list payments, STI data | `CompanyBankService` visibly commits Inventory and Accounts transactions independently; not a distributed transaction. |
| FX source | FX services retrieve/configure daily rates and live/suggested rates | Currency pairs and rates | Missing-rate behavior is validated by FX services; provider retry/timeout behavior is NOT VERIFIED. |
| File storage | Backend writes/reads bank slips, proofs, and receipt/agent payment documents | `storage/bank-slips`, `payment-proofs`, `agent-bank-slips`, `agent-payment-receipt` | File cleanup and durable-storage guarantees are NOT VERIFIED. |

## 6. Complete Repository Structure

```text
E:\accounts
├── PHASE_1_COMPLETE_PROJECT_DOCUMENTATION.md
├── Alchem_Accounts_Functional_Flow_Document.docx
├── DATABASE HANDOVER DOCUMENT.docx
├── Alchem_Accounts_Developer_Handover_Document_v1.0.docx
├── alchem-accounts-api/
│   ├── package.json, tsconfig.json, tsconfig.build.json, nest-cli.json
│   ├── README.md, reset.txt, logs/sti/
│   ├── src/
│   │   ├── main.ts, app.module.ts
│   │   ├── common/ (guards, middleware, filters, decorators, constants)
│   │   ├── config/ (app, auth, database, env, services)
│   │   ├── database/ (bootstrap, creators, seeders, config, types, utils)
│   │   ├── infrastructure/ (HTTP and logger)
│   │   ├── modules/accounting/
│   │   │   ├── auth, coa, company, currencies, fiscal-period
│   │   │   ├── accounting-events, posting, voucher, general-ledger
│   │   │   ├── sync, ar, ap, payables, payment-mode, bank, bank-slip
│   │   │   ├── fx, expense, cashier, audit, reports
│   │   │   └── entities and integration entities
│   │   └── types/pdfkit.d.ts
│   ├── storage/ (slips, payment proofs, agent documents)
│   └── test/ (E2E spec and Jest configuration)
└── frontend/
    ├── package.json, vite.config.ts, tsconfig.json, tailwind.config.js
    ├── index.html, index.css, public/, metadata.json
    └── src/
        ├── main.tsx, app/App.tsx
        ├── components/ (common, layout, UI, AP, AR)
        ├── context/ (auth, company, fiscal period, theme)
        ├── features/ (accounting, posting, AP, AR, reports, audit, cashier, expenses, FX, GL, settings)
        ├── hooks/ (cash flow, P&L, trial balance)
        ├── lib/ (Axios, API clients, utilities, mock data)
        ├── services/ (report clients)
        └── types/
```

The backend `src` is runtime code and database/application configuration. `database` contains bootstrap and seeds, not a checked-in authoritative schema dump. The frontend `features` folders own screen-specific actions and API adapters; `context` owns cross-screen state.

## 7. Technology Stack

- Backend: NestJS, TypeScript, TypeORM, Axios/HTTP support, Swagger, class-validator through the global pipe.
- Frontend: React, TypeScript, Vite, Tailwind/PostCSS, Axios, React Router patterns in `App.tsx`.
- Database: TypeORM connections. Exact DB engine/version is NOT VERIFIED from the available source summary; connection configuration is in [database.config.ts](alchem-accounts-api/src/config/database.config.ts).
- Tests: Jest/E2E configuration exists; broad behavioral coverage is NOT VERIFIED.

## 8. Backend Architecture

The dominant path is controller -> DTO/pipe -> service -> repository/entity -> database. Feature modules frequently add workflow services around a core service. The posting subsystem is intentionally separate from operational synchronization so a source transaction can resolve an accounting event and construct a journal.

Important files:

- Bootstrap: [main.ts](alchem-accounts-api/src/main.ts)
- Composition: [accounting.module.ts](alchem-accounts-api/src/modules/accounting/accounting.module.ts)
- Global filter: [global-exception.filter.ts](alchem-accounts-api/src/common/exceptions/global-exception.filter.ts)
- Correlation middleware: [correlation-id.middleware.ts](alchem-accounts-api/src/common/middleware/correlation-id.middleware.ts)
- Database creation: [database-bootstrap.service.ts](alchem-accounts-api/src/database/bootstrap/database-bootstrap.service.ts)
- Posting engine: [posting-engine.service.ts](alchem-accounts-api/src/modules/accounting/posting/services/posting-engine.service.ts)

## 9. Frontend Architecture

`App.tsx` defines authenticated application routes for dashboard, COA, ledger, vouchers, FX revaluation, events/mappings, posting center, cashier, AR customers/receipts/aging, AP suppliers/payments/aging, agent invoices, reports, expenses, audit, and settings. `Login.tsx` is the login surface. `AuthContext`, `CompanyContext`, `FiscalPeriodContext`, and `ThemeContext` provide cross-cutting state.

The shared client in [frontend/src/lib/api.ts](frontend/src/lib/api.ts) reads a JWT from local storage, injects `fiscal_period_id`, and uses `VITE_API_URL` or `/api/v1`. Feature clients then update local React state after responses. Loading/error conventions vary by feature.

```mermaid
flowchart LR
  Page[Route/page] --> Component[Feature component/form]
  Component --> Client[Feature API client]
  Client --> Axios[Shared Axios client]
  Axios --> Controller[Nest controller]
  Controller --> Service[Service/workflow]
  Service --> Database[(Accounts or integration DB)]
  Database --> State[Response/state refresh]
```

## 10. Authentication and Authorization

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as AuthController
  participant S as AuthService
  participant U as UserServiceClient
  participant E as External user service
  B->>A: POST /api/v1/auth/signin
  A->>S: signin(dto)
  S->>U: signin(credentials)
  U->>E: authentication request
  E-->>U: identity/auth result
  U-->>S: result
  S-->>B: JWT and company/fiscal context
  B->>A: authenticated API request
```

`AuthService` signs in through the external client and resolves company/fiscal context. The response includes token, identity, roles, company, and current fiscal period. The repository contains an empty [jwt.guard.ts](alchem-accounts-api/src/common/guards/jwt.guard.ts); the active `RequireAuthHeaderGuard` only checks that an `Authorization` header exists. A global signature/expiry/role validation path was not found. This is a verified security limitation, not an assumption.

Roles, user identity, company context, fiscal context, and OTP details should be treated as **NOT VERIFIED** beyond the code paths named above unless confirmed in the relevant DTO/service. Secrets are configured through environment variables and are intentionally omitted.

## 11. Database Architecture

The application has Accounts-owned tables plus integration entities mapped to external databases. Database bootstrap can create/synchronize structures in selected bootstrap modes, while live connections visibly set `synchronize: false`. No migration directory or `accounts.sql` dump is checked in. `reset.txt` is destructive: it truncates accounting data, resets external posting/payment flags, and deletes selected leaf COA accounts.

## 12. Complete Database Table Catalog

The following is the complete table-name catalog recovered from entity declarations and source references. Ownership and purpose are application-level observations. SQL constraints are addressed in Section 13.

### Accounts-owned or Accounts-facing tables

| Table | Observed purpose |
|---|---|
| `audit_logs` | Technical/business audit records. |
| `bank_slip_templates` | Bank-slip template definitions. |
| `bank_details` | Bank detail records used by bank/payment flows. |
| `bank_master` | Bank master data. |
| `accounting_event_mapping_line` | Debit/credit mapping lines for accounting events. |
| `accounting_event` | Configurable accounting event definitions. |
| `accounting_sync_log` | Operational-to-accounting synchronization history/status. |
| `agent_payments` | Agent payment records. |
| `ap_invoice_state` | AP invoice accounting/outstanding state. |
| `ap_ledger` | Supplier/AP ledger entries. |
| `ap_note_adjustments` | AP note adjustment records. |
| `ap_note_items` | AP note line items. |
| `ap_notes` | AP debit/credit notes. |
| `ap_payment_audit` | AP payment audit records. |
| `ap_payments` | AP payment workflow records. |
| `ap_supplier_account` | Supplier-to-COA/account relationship. |
| `ap_supplier_summary` | Supplier outstanding/summary state. |
| `ar_audit_logs` | AR-specific audit records. |
| `ar_debtor_account` | Customer/debtor ledger-account relationship. |
| `ar_invoice_state` | AR invoice accounting/outstanding state. |
| `ar_ledger` | Customer/AR ledger entries. |
| `ar_manual_adjustments` | AR manual adjustments. |
| `ar_receipt_allocation` | Receipt-to-invoice allocations. |
| `ar_receipt_payment_details` | Payment instrument/details for receipts. |
| `ar_receipts` | Customer receipt workflow records. |
| `ar_unallocated_balance` | Unallocated/on-account/advance receipt balance. |
| `bank_ledger_mapping` | Bank/account-to-COA mapping. |
| `bank_slip_template_assignments` | Bank/template assignment. |
| `chart_of_accounts` | COA hierarchy and posting accounts. |
| `company_fiscal_settings` | Company accounting/fiscal configuration. |
| `currency_master` | Supported currencies. |
| `exchange_rates` | Exchange-rate records used by invoice/payment paths. |
| `expense_claims` | Expense claim records. |
| `expense_vouchers` | Expense voucher records. |
| `fiscal_periods` | Company fiscal periods and open/closed state. |
| `general_ledger_entries` | Posted GL entries. |
| `journal_entries` | Journal headers. |
| `journal_lines` | Debit/credit journal lines. |
| `payment_mode` | Payment mode to ledger configuration. |
| `sti_expense_details` | STI expense details. |
| `sti_expense_entries_audit` | STI expense entry audit. |
| `supplier_coa_mapping` | Supplier-to-COA mapping. |
| `fx_account_mapping` | FX gain/loss account mapping. |
| `fx_daily_rates` | Daily FX rates. |
| `fx_rate_history` | Historical/changed FX rates. |
| `fx_revaluation_lines` | Lines in an FX revaluation run. |
| `fx_revaluation_run` | FX revaluation run header/status. |

### External-source tables referenced by integration entities

| Table | Source domain | Observed use |
|---|---|---|
| `sales_head` | Sales | Sales invoice header and posting state. |
| `client_master` | Sales | Customer source data. |
| `client_contact_details` | Sales | Customer contact data. |
| `commercial_invoice` | Sales/Inventory | Commercial invoice header and purchase sync source. |
| `commercial_invoice_details` | Sales/Inventory | Commercial invoice lines. |
| `supplier_master` | Inventory/Purchase | Supplier source data. |
| `payment_waiting_list` | Inventory/Purchase | Payable waiting list and duplicate key. |
| `supporting_accounts` | Inventory/Purchase | Supporting account data. |
| `sti_invoice` | Inventory/Purchase | Agent/STI invoice source. |
| `users` | Users | Authentication/company relationship lookup. |
| `company_master` | Users | Company context lookup. |

## 13. Complete Column-Level Database Dictionary

### Authority and completeness

The requested `accounts.sql` is absent. Consequently the following facts cannot be safely stated for any column: SQL datatype, character length, precision/scale, nullability, default, generated behavior, primary-key definition, foreign-key enforcement, unique constraints, ordinary indexes, composite indexes, collation, and database-level check constraints. **Status: NOT VERIFIED FROM AVAILABLE SOURCE.**

Entity decorators do identify application properties and table mappings. The authoritative per-column artifact should be produced by adding the actual schema dump or querying the live database with `information_schema`/catalog metadata. Until then, every table has this exact limitation:

> **Column-level status**: Application entity properties and some relations are present in `src`; SQL nullability/default/index/FK metadata is NOT VERIFIED FROM AVAILABLE SOURCE. Column business meaning is only asserted where a service, DTO, query, or calculation visibly uses it. Otherwise: `Reason: Not verifiable from the supplied source code/schema.`

### Table-by-table verified purpose and column evidence

The table list below is intentionally exhaustive. For each table, entity files are the application-level source of columns; all SQL-only attributes remain unverified as stated above.

- **`audit_logs`**: Audit entity/service records action, entity type/id, actor, old/new values, and timestamps where declared. Used by `AuditService`, `AuditLogService`, summary/export endpoints, and business workflows. Read for audit views/export; inserted by audit paths. Exact nullable behavior and whether every workflow writes audit rows are NOT VERIFIED.
- **`bank_slip_templates`**: Template identity/content/configuration used by bank-slip generation and template endpoints. Read by bank-slip services; inserted/updated by setup endpoints. Missing template data blocks or changes generated slips; exact columns/constraints NOT VERIFIED.
- **`bank_details`**: Bank instrument/details used by AR/AP and external integration records. Read during payment/bank validation; write behavior depends on owning module. Exact ownership and column semantics NOT VERIFIED.
- **`bank_master`**: Bank master records used by bank setup and auth/integration lookups. Read by bank master services and related clients; write via master-bank endpoints. Exact company scoping and uniqueness NOT VERIFIED.
- **`accounting_event`**: Event code/name/activation/configuration used to select posting rules. Read by `EventPostingService`/`PostingEngineService`; seeded and maintained by accounting-event endpoints. Missing/incorrect event prevents or misroutes posting.
- **`accounting_event_mapping_line`**: Mapping line account direction/type and resolution metadata. Read while building debit/credit lines; inserted/updated by mapping CRUD and seeds. Incorrect direction or account resolution can produce an invalid or economically wrong journal.
- **`accounting_sync_log`**: Sync/posting attempt status, source reference, error/history metadata. Read by sync status/history endpoints; inserted/updated by sync services. Used for operational diagnostics and duplicate/history checks where implemented.
- **`journal_entries`**: Journal header, voucher/reference/date/company/fiscal context and posting state as declared by entities/services. Created by voucher/posting services, read by journal/report/detail APIs, updated for posting/reversal where implemented. It anchors `journal_lines`.
- **`journal_lines`**: Individual debit/credit account amounts and reference context. Created with journal headers; read by GL/report/detail services. Non-balanced or wrongly-accounted lines directly corrupt accounting output; balance validation is performed by posting logic.
- **`general_ledger_entries`**: Posted ledger rows derived from journal lines. Written by posting/GL services after journal creation; read by ledger and reports. Missing rows make journals invisible in GL/reporting.
- **`chart_of_accounts`**: Account code/name/type, parent relationship, active/locked/posting characteristics, currency/control metadata where declared. Managed by COA service/controller; resolved by `AccountResolverService`; read by GL/reports. Parent/group accounts should not receive postings when the service requires leaf/posting accounts; exact enforcement is implementation-specific.
- **`fiscal_periods`**: Company period dates and lifecycle state. Managed by `FiscalPeriodService`; read during transaction-date/posting validation and reports; opened/closed/reopened by period endpoints. Closed/missing periods restrict posting according to service checks.
- **`company_fiscal_settings`**: Company fiscal/base-currency settings used to resolve period and accounting context. Read by company/fiscal/report/posting paths; write endpoints vary. Exact fields and defaults NOT VERIFIED.
- **`currency_master`**: Currency code/name/status/master data. Read by currency, bank, FX, invoice/payment, and reporting paths; maintained by currency endpoints. Incorrect currency prevents or misstates FX/base conversion.
- **`exchange_rates`**: Invoice/payment exchange-rate values used by FX/integration paths. Read during base-currency and realized FX calculations; inserted/updated by rate workflows. Missing rate is validated by FX services; exact fallback behavior is NOT VERIFIED.
- **`fx_daily_rates`**: Daily pair/date/rate records used by daily-rate setup, live/suggested-rate, and validation endpoints. Written by `FxRateService`; read by FX calculations/revaluation. Missing/incorrect rate affects converted amounts.
- **`fx_rate_history`**: Historical rate changes/source records used for traceability. Written when rates/history are maintained; read by history endpoints. Exact retention and relation enforcement NOT VERIFIED.
- **`fx_account_mapping`**: Company/module/currency gain/loss account mapping. Read by FX revaluation/posting; maintained through mapping endpoints. Missing mapping blocks or misroutes gain/loss posting.
- **`fx_revaluation_run`**: Revaluation header/date/status/voucher context. Created by `FxRevaluationService`, read by preview/history/reversal, updated on post/reverse. Used for duplicate run protection and reversal identity where implemented.
- **`fx_revaluation_lines`**: Per-account/invoice revaluation values and gain/loss result. Created with a run, read in history/reporting, used by posting/reversal. Incorrect lines distort unrealized FX.
- **`ar_invoice_state`**: AR invoice outstanding/status and source reference state. Written by sales sync and AR workflows; read by aging, customer detail, allocation, and debtor balance. Drives UNPAID/PARTIAL/PAID behavior where the service evaluates balances.
- **`ar_debtor_account`**: Customer source key to debtor/COA account mapping. Read by customer ledger resolution/posting; created/maintained by AR setup/workflow. Missing mapping prevents customer-specific AR posting.
- **`ar_ledger`**: Customer ledger movements derived from invoices, receipts, allocations, and adjustments. Written by AR workflows; read by balances/aging/detail. Incorrect entries change debtor balances.
- **`ar_receipts`**: Receipt header/status/customer/amount/context. Created by `ARService`; transitioned by confirmation/allocation/approval workflow; read by receipt APIs. Receipt state controls when accounting and allocation effects occur.
- **`ar_receipt_payment_details`**: Instrument-level receipt details such as mode/bank/cheque-like data where declared. Written with receipts and read during validation/confirmation. Incorrect details can fail bank/mode validation.
- **`ar_receipt_allocation`**: Receipt amount allocated to a specific invoice. Written by `ReceiptAllocationService`; read for invoice/receipt balances. Duplicate/over-allocation is guarded by validation; exact tolerance is NOT VERIFIED.
- **`ar_unallocated_balance`**: Remaining receipt balance, advance, or on-account amount. Written by receipt allocation/unallocated workflows; read for customer balance. Incorrect value misstates available credit.
- **`ar_manual_adjustments`**: Manual AR adjustment amount/reason/reference. Written through manual-adjust endpoint; read in ledger/balance/audit paths. It changes customer outstanding and requires audit context where implemented.
- **`ar_audit_logs`**: AR-specific audit rows for receipt/adjustment lifecycle. Written by AR workflows and read by AR audit/history. Coverage is not proven universal.
- **`ap_invoice_state`**: AP invoice outstanding/status/source state. Written by purchase/agent sync and AP payment/ledger workflows; read by aging/payment readiness. Drives closure/outstanding calculations.
- **`ap_ledger`**: Supplier ledger movements for invoices, payments, notes, and adjustments. Written by AP services; read by supplier balance/aging. Wrong rows misstate supplier liability.
- **`ap_supplier_account`**: Supplier-to-ledger/COA mapping. Read by supplier ledger resolution/posting; maintained by AP setup where exposed. Missing mapping prevents supplier-specific posting.
- **`ap_supplier_summary`**: Supplier outstanding/summary projection. Read by AP aging and supplier screens; updated by AP workflows where implemented. Recalculation/consistency guarantees NOT VERIFIED.
- **`ap_payments`**: AP payment workflow header, supplier, amount, status, voucher/bank-slip references. Created by supplier-payment services; transitioned through slip/proof/completion. Read by AP payment APIs and payment lifecycle.
- **`ap_payment_audit`**: AP payment state/audit history. Written during payment transitions; read for history/troubleshooting. Exact actor/value fields NOT VERIFIED.
- **`ap_notes`**: AP note header for supplier adjustments. Written/read by AP note services where present. Accounting impact and endpoint coverage require source confirmation; unused portions are NOT VERIFIED.
- **`ap_note_items`**: AP note detail rows. Relationship to `ap_notes` is application-level unless SQL confirms FK. Exact posting behavior NOT VERIFIED.
- **`ap_note_adjustments`**: Applied adjustment rows for AP notes. Used in supplier liability calculations only where service queries it; otherwise NOT VERIFIED.
- **`agent_payments`**: Agent payment records and lifecycle references. Written/read by `AgentPaymentService` and agent-payment controller; bank slip/proof/payment confirmation may update it. Exact relation to `payment_waiting_list` is logical unless SQL confirms FK.
- **`payment_mode`**: Payment-mode code/name and mapped ledger behavior. Read by voucher/AR/AP/bank validation; maintained by payment-mode setup. Missing mapping prevents valid cash/bank posting.
- **`bank_ledger_mapping`**: Bank/company/account mapping used to resolve bank ledger. Read by bank and payment flows; written by mapping endpoints. Missing mapping blocks bank payment/receipt readiness.
- **`bank_slip_template_assignments`**: Associates bank/company/payment context to a slip template. Read during generation; written by assignment endpoints. Incorrect assignment creates wrong or unavailable slips.
- **`expense_claims`**: Expense claim source/state. Read by expense/cashier workflows and written by source/import paths where present. Exact lifecycle and columns NOT VERIFIED.
- **`expense_vouchers`**: Booked expense voucher/accounting reference. Written by `ExpenseAccountingService`; read by cashier/report/audit paths. Transaction-sharing caveat is documented in Section 36.
- **`sti_expense_details`**: STI expense detail values used by cashier/expense booking. Read by cashier and expense accounting; write source may be external. Exact columns NOT VERIFIED.
- **`sti_expense_entries_audit`**: Audit trail for STI expense entries. Written by STI/cashier workflows; read by paid/history endpoints. Coverage and retention NOT VERIFIED.
- **`audit_logs` / `ar_audit_logs` / `ap_payment_audit`**: These are separate technical/domain audit stores. Do not assume one is a complete replacement for another; actual write coverage is service-specific.

### Column behavior rules

Where source code verifies a column’s use, it is read/written by the named service and participates in the named workflow. For every unlisted property in an entity, use: `Reason: Not verifiable from the supplied source code/schema.` NULL handling, incorrect-value behavior, duplicate detection, joins, company isolation, FX calculations, and audit/report participation must be confirmed from the entity plus every query before being asserted.

## 14. Database Relationships

Verified or strongly evidenced application relationships include:

- `journal_entries` 1-to-many `journal_lines`; one header groups balanced debit/credit lines.
- `journal_lines` resolve to `chart_of_accounts`; this supplies the posting account and GL identity.
- `accounting_event` 1-to-many `accounting_event_mapping_line`; mappings turn business events into lines.
- `ar_receipts` 1-to-many `ar_receipt_allocation`; one receipt may settle several invoices.
- `ar_receipts` 1-to-1/logical 1-to-1 `ar_receipt_payment_details`; instrument details belong to a receipt.
- `ar_invoice_state` relates logically to Sales invoice source rows and `ar_ledger`; source invoice identity is needed to update outstanding state.
- `ap_invoice_state` relates logically to purchase/agent source rows and `ap_ledger`; supplier identity is needed for liability resolution.
- `ap_payments` relates logically to `payment_waiting_list`, supplier, bank slip, proof, and `ap_invoice_state`.
- `fx_revaluation_run` 1-to-many `fx_revaluation_lines`; run headers group valuation changes.
- `bank_ledger_mapping` relates company banks to COA accounts; this solves bank-ledger resolution.
- COA rows have a parent/child hierarchy; parent/group rows organize accounts, leaf/posting rows receive journal lines where enforced by the resolver.

Whether each relationship is enforced by an SQL FK, unique constraint, or index is **NOT VERIFIED**. Missing relationships can produce orphan rows, duplicate settlement, wrong ledger resolution, or reports that cannot join operational and accounting state.

## 15. Database ER Diagrams

```mermaid
erDiagram
  ACCOUNTING_EVENT ||--o{ ACCOUNTING_EVENT_MAPPING_LINE : maps
  JOURNAL_ENTRY ||--|{ JOURNAL_LINE : contains
  CHART_OF_ACCOUNTS ||--o{ JOURNAL_LINE : receives
  JOURNAL_LINE ||--o{ GENERAL_LEDGER_ENTRY : posts
  CHART_OF_ACCOUNTS ||--o{ CHART_OF_ACCOUNTS : parent
  AR_RECEIPT ||--o{ AR_RECEIPT_ALLOCATION : allocates
  AR_INVOICE_STATE ||--o{ AR_RECEIPT_ALLOCATION : settled_by
  AR_RECEIPT ||--o| AR_RECEIPT_PAYMENT_DETAILS : details
  FX_REVALUATION_RUN ||--|{ FX_REVALUATION_LINE : contains
  FX_ACCOUNT_MAPPING ||--o{ FX_REVALUATION_LINE : accounts
  AP_INVOICE_STATE ||--o{ AP_LEDGER : has
  AP_PAYMENT ||--o{ AP_PAYMENT_AUDIT : audited
  BANK_LEDGER_MAPPING }o--|| CHART_OF_ACCOUNTS : resolves
```

Names in this conceptual diagram are normalized labels for the physical snake_case tables. Exact FK cardinality is not asserted without SQL.

## 16. Master Data and Configuration

Company, currency, payment mode, bank, bank-slip template, COA, accounting event, event mapping, FX mapping, and fiscal period setup are exposed through configuration controllers/services. Seed material exists under `database/seeders` and includes COA, payment modes, bank-slip templates, accounting events, and mapping lines. Seed idempotency and environment-specific overrides are NOT VERIFIED.

## 17. Chart of Accounts

`chart_of_accounts` is managed through tree/create/update/delete, active toggle, and lock toggle endpoints. `AccountResolverService` resolves static and dynamic accounts. Customer, supplier, and bank ledgers use mapping tables or resolver logic rather than hard-coded UI selections in the posting path. Account locking/deletion behavior is service-controlled; SQL soft-delete metadata is NOT VERIFIED.

```mermaid
graph TD
  Root[Root/group account] --> AR[Accounts Receivable group]
  AR --> Customer[Customer leaf/debtor accounts]
  Root --> AP[Accounts Payable group]
  AP --> Supplier[Supplier leaf accounts]
  Root --> Bank[Bank/cash group]
  Bank --> BankLeaf[Mapped bank posting account]
  Root --> FXG[FX gain/loss accounts]
```

This is a structural example based on resolver concepts; exact seeded account codes are not reproduced unless verified in seed files.

## 18. Fiscal Period

`FiscalPeriodService` and its controller expose list/current/detail/create/open-current/close/reopen operations. Posting and reports use company/fiscal context and transaction dates. A closed period should prevent posting when the service validation rejects it; exact reopening permissions and no-period HTTP responses are source-specific and should be confirmed in the service. Current-period resolution is also included in auth response and frontend context.

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> OPEN
  OPEN --> CLOSED
  CLOSED --> OPEN: reopen endpoint
  OPEN --> LOCKED: implementation-specific close/lock state
```

`LOCKED` is included only if the entity/service exposes that distinct state; otherwise status is **NOT VERIFIED**.

## 19. Accounting Events

Events are configurable through event CRUD and mapping-line CRUD. Seeds provide event definitions and mappings. An event is selected by sync/business operation, its mapping lines are loaded, dynamic/static accounts are resolved, amounts are resolved, and debit/credit lines are constructed. Exact event names and every mapping amount require reading the seed JSON and are not inferred here.

## 20. Accounting Event Mapping

```mermaid
flowchart LR
  Source[Sales / purchase / receipt / expense event] --> Event[accounting_event]
  Event --> Lines[accounting_event_mapping_line]
  Lines --> Context[Posting context]
  Context --> Resolver[AccountResolverService]
  Resolver --> Amounts[AmountResolverService]
  Amounts --> Journal[JournalBuilderService]
```

Static accounts come from mapping configuration; dynamic accounts are resolved from customer, supplier, bank, or other business context. Missing mappings are expected to fail validation rather than silently invent an account.

## 21. Posting Engine

The core path in [posting-engine.service.ts](alchem-accounts-api/src/modules/accounting/posting/services/posting-engine.service.ts) checks event existence and duplicate protection, builds a journal, persists header/lines, posts GL rows, runs post-posting hooks, and commits or rolls back. Supporting classes include `JournalBuilderService`, `AccountResolverService`, `AmountResolverService`, and `EventPostingService`.

```mermaid
flowchart TD
  Tx[Business transaction] --> E[Accounting event]
  E --> M[Mapping lines]
  M --> C[Posting context]
  C --> R[Resolve static/dynamic accounts]
  R --> L[Construct debit/credit lines]
  L --> B{Balanced?}
  B -- no --> X[Reject and rollback]
  B -- yes --> J[Create journal entry]
  J --> JL[Create journal lines]
  JL --> GL[Post general ledger]
  GL --> H[Post-posting hooks / AR/AP state]
  H --> A[Audit/history]
```

Balance validation, duplicate checks, fiscal-period checks, and transaction behavior are implemented at service level. Exact tolerance/rounding is **NOT VERIFIED** unless present in the amount/balance helpers.

## 22. Voucher System

`VoucherService` manages journal/voucher lifecycle and exposes receipt, payment, contra, manual, post, edit, delete, and reverse operations. `VoucherNumberService` scans relevant tables and uses pessimistic locking/`FOR UPDATE` to protect concurrent number generation. The need to scan multiple tables is to avoid collisions across voucher families when the implementation shares a sequence namespace; exact prefix/format per type must be taken from the service/seed/config and is otherwise **NOT VERIFIED**.

```mermaid
sequenceDiagram
  participant V as VoucherService
  participant N as VoucherNumberService
  participant DB as Database
  V->>N: request next number/type/year
  N->>DB: lock sequence/inspect existing numbers
  DB-->>N: next available value
  N-->>V: voucher number
  V->>DB: create/update journal header and lines
```

## 23. Sales Invoice Accounting

```mermaid
flowchart TD
  Sales[(Sales DB: sales_head)] --> Eligibility[Eligibility and duplicate checks]
  Eligibility --> Pending[Pending sync queue]
  Pending --> Sync[SalesSyncService]
  Sync --> Customer[Customer/debtor resolution]
  Customer --> Event[Sales accounting event]
  Event --> Post[Posting engine]
  Post --> Journal[Journal and GL]
  Post --> AR[AR invoice state/ledger]
  Sync --> Flag[Sales posting state update]
```

The sync path checks source approval/posting state and invoice totals/tax as implemented by `SalesSyncService` and related validators. It must prevent duplicate accounting and update source posting state after success. Exact approval enum values, tax-zero line omission, and rollback across Sales DB plus Accounts DB must be confirmed in the method body; they are not generalized here.

Where tax exists, the documented accounting shape is typically Dr customer/AR, Cr revenue, Cr output tax, but this exact mapping is only authoritative when the configured event mapping contains it. If tax is zero, the tax line is omitted only if the amount resolver/mapping logic does so; **NOT VERIFIED** globally.

## 24. Purchase Invoice Accounting

```mermaid
flowchart TD
  Purchase[(Inventory DB: commercial_invoice)] --> Ready[GRN/approval/readiness checks]
  Ready --> Sync[PurchaseSyncService]
  Sync --> Supplier[Supplier ledger resolution]
  Supplier --> Currency[Currency and FX validation]
  Currency --> Event[PURCHASE_INVOICE event if configured]
  Event --> Post[Posting engine]
  Post --> Journal[Journal and GL]
  Post --> AP[AP invoice state and ledger]
  Sync --> Log[Accounting sync log/source status]
```

The source references `commercial_invoice`, supplier data, invoice status/readiness, accounting-posted flags, totals/tax, and currency/rate paths. Exact `GRN-DONE` comparison, status values, and source update timing are implementation-specific and must be checked in `PurchaseSyncService`; any handover claim that differs is a documented/code discrepancy candidate.

## 25. Agent Invoice Accounting

Agent invoices are handled by `AgentInvoiceSyncService` and agent payment/payables services. The repository uses the same purchase-oriented accounting infrastructure in parts of this path; whether every agent invoice selects `PURCHASE_INVOICE` versus a distinct event must be verified from the event selection branch and seed mappings. Current code evidence indicates reuse is possible/current behavior, but intent is **NOT VERIFIED**.

The relevant source is the agent sync controller/service and `agent-payment.controller.ts`. Important state includes source approval/accounting status, `payment_waiting_id`, supplier/agent identity, tax/currency, AP state, payment voucher, and later bank-slip/payment lifecycle. Duplicate checks use source/payment-waiting identity where implemented; exact compound uniqueness is **NOT VERIFIED** without SQL.

## 26. Accounts Receivable

AR controllers expose customer lookup, mapped banks, receipt creation/list/detail, confirm, allocate, approve, manual adjustment, and aging. `ARService`, `ReceiptValidationService`, `ReceiptAllocationService`, `ReceiptWorkflowService`, `DebtorBalanceService`, `UnallocatedBalanceService`, and `StiTriggerService` own the workflow.

```mermaid
flowchart TD
  Invoice[Sales invoice] --> State[ar_invoice_state]
  State --> Balance[Customer outstanding]
  Receipt[ar_receipts] --> Details[Payment details]
  Receipt --> Allocation[ar_receipt_allocation]
  Allocation --> State
  Receipt --> Unallocated[ar_unallocated_balance]
  Receipt --> Confirm[Confirm/approve workflow]
  Confirm --> GL[GL / AR ledger]
  GL --> Audit[AR audit]
```

Payment modes include cash/bank and instrument-specific paths such as cheque, DD, UPI, and transfer where represented by DTOs/services. Bank mapping is validated for bank-dependent modes. Allocation must not exceed available receipt or invoice balance; exact tolerance, advance, and on-account formulas are **NOT VERIFIED** unless found in `ReceiptAllocationService`. Receipt operations use QueryRunner transactions and at least one pessimistic write lock.

## 27. Accounts Payable

AP exposes supplier details/aging, supplier payments, voucher creation, payment detail, bank slip generation/regeneration/download, proof upload, and completion. `ApService`, `SupplierPaymentService`, `CompletePaymentService`, `ApLedgerService`, `ApAllocationService`, and `ApInvoiceStateService` coordinate it.

```mermaid
flowchart TD
  Invoice[Purchase/agent invoice] --> APState[ap_invoice_state]
  APState --> Wait[payment_waiting_list readiness]
  Wait --> Ready[READY_FOR_PAYMENT]
  Ready --> Validate[Supplier/bank/duplicate validation]
  Validate --> Voucher[Payment voucher]
  Voucher --> Slip[Bank slip]
  Slip --> Proof[External proof/upload]
  Proof --> Complete[Payment completion]
  Complete --> FX[Payment FX resolution]
  FX --> GL[GL and AP ledger]
  GL --> Closed[AP outstanding/closure]
```

The requested duplicate rule involving `payment_waiting_id` and `supplier_key + invoice_number` is a business concern visible in the integration/payment paths, but exact query and unique-index enforcement are **NOT VERIFIED** without SQL and the complete method bodies. Removing either check could permit duplicate payment against the same waiting item or duplicate supplier invoice identity.

## 28. Payments and Receipts

AR receipts have create/confirm/allocate/approve phases. AP payments have voucher, slip, proof, and completion phases. A payment/receipt may post accounting only at confirmation/completion or an earlier voucher phase depending on the service. The exact timing is workflow-specific; do not assume bank settlement equals GL posting.

## 29. Bank and Bank Slip

Bank architecture is layered:

```mermaid
flowchart LR
  Mode[Payment mode] --> Ledger[Ledger account]
  Bank[Bank master] --> CompanyBank[Company bank]
  CompanyBank --> Map[Bank ledger mapping]
  Map --> Ledger
  CompanyBank --> Assignment[Slip template assignment]
  Assignment --> Template[Bank slip template]
```

Company-bank, bank-master, bank-ledger mapping, currency, and slip-template endpoints exist under bank controllers. Bank readiness requires the configuration that the specific service validates; missing mapping/template/account should fail that path. Exact error status is documented in Section 37 only where generic Nest exception handling applies.

## 30. Foreign Exchange

FX services include invoice/rate management, daily rates, validation, suggested/live rates, mappings, revaluation preview/post/reverse/history. `FxInvoiceService`, `FxRateService`, `FxValidationService`, `FxRevaluationService`, and `FxMappingService` are the key owners.

Observed accounting concepts:

- Foreign-to-base conversion follows the configured direction; a common form is `Base Amount = Foreign Amount * FX Rate`, but the exact inversion/direction must follow the service’s formula.
- Realized FX compares invoice and payment base values; the exact sign convention is **NOT VERIFIED** without the method implementation.
- Revaluation creates a run and lines, posts gain/loss using `fx_account_mapping`, and supports reversal by run id.
- Missing rates/mappings are validation failures in the FX services; exact fallback/override policy is method-specific.
- Hard-coded currency/account values, if any, must be confirmed by source inspection; no values are reproduced here.

```mermaid
flowchart TD
  Foreign[Foreign invoice/payment] --> Rate[Daily/history rate]
  Rate --> Convert[Base conversion]
  Convert --> Realized[Realized FX on settlement]
  Balance[Open foreign balance] --> Preview[Revaluation preview]
  Preview --> Run[fx_revaluation_run]
  Run --> Lines[fx_revaluation_lines]
  Lines --> Accounts[Gain/loss account mapping]
  Accounts --> Post[Post or reverse]
```

## 31. Expenses

Expense entities include claims, vouchers, STI details, and STI audit. `ExpenseAccountingService` books expenses and can use manual journal/posting services. `POST /accounting/expenses/:expenseId/book` is the principal observed booking route. Exact debit expense/credit cash or payable mapping comes from event/configuration and must not be inferred.

## 32. Cashier

Cashier endpoints list STI expenses, confirm them, summarize, list paid items, and print voucher/audit documents. `CashierService` uses a transaction through `CashierRepository`. The frontend has a separate payment-history client that currently returns an empty list with a “No backend endpoint yet” comment; this is a verified incomplete surface. Whether cashier confirmation itself posts accounting or only marks source payment state is workflow-specific; the booking path must be followed in `CashierService` and is otherwise **NOT VERIFIED**.

## 33. General Ledger

General ledger endpoints return account balances, flat COA, account detail, and voucher detail. GL rows originate from posted journal lines. Reports aggregate journal/GL data according to each report service. A journal that exists but has not been posted should not be treated as a finalized GL balance unless the query explicitly includes it.

## 34. Reporting

Observed report services/controllers cover trial balance, profit/loss, balance sheet, cash flow, active fiscal period, account groups, debugging, account drill-down, and voucher detail. Frontend clients are under `frontend/src/services` and report feature folders. Source tables are primarily journals, lines, GL entries, COA, fiscal periods, and AR/AP state where the report requires operational balances. Exact filters, currency conversion, and date inclusivity must be confirmed per service.

## 35. Audit

Audit endpoints provide list, summary, detail, and export. `AuditService`, `AuditLogService`, `AuditSummaryService`, and `AuditExportService` handle technical/business audit concerns. Audit records can contain entity type/id, action, actor, timestamps, and old/new values where declared. Coverage is not universal: AR/AP/STI have additional audit stores, and best-effort versus mandatory writes must be confirmed per workflow.

## 36. Transaction and Concurrency Model

Observed mechanisms:

- AR receipt/workflow operations use QueryRunner transactions and a `pessimistic_write` lock.
- Voucher create/update/reversal uses QueryRunner transactions.
- `PostingEngineService` owns a transaction unless supplied an external QueryRunner.
- Supplier payment, agent payment, FX revaluation, accounting events, and sales sync use QueryRunner transactions.
- Expense accounting uses a pessimistic write lock, but `ExpenseAccountingService` calls voucher/posting methods without visibly passing its QueryRunner; the claimed single transaction is therefore not guaranteed by the visible call chain.
- `VoucherNumberService` uses pessimistic locking and SQL `FOR UPDATE` for concurrent sequence allocation.
- Cashier uses `dataSource.transaction()`.
- `CompanyBankService` opens separate Inventory and Accounts transactions and commits them independently; this is not atomic distributed work.

```mermaid
flowchart TD
  Outer[Outer QueryRunner] --> Business[Business operation]
  Business --> Post[Posting engine]
  Post --> Same{Same QueryRunner supplied?}
  Same -- yes --> Atomic[One transaction boundary]
  Same -- no --> Independent[Independent transaction/visibility risk]
```

Danger: opening an independent QueryRunner inside an outer operation can hide uncommitted rows, commit partial work, or create rollback gaps. This risk is confirmed for the expense call chain described above; other paths require method-level review.

## 37. Error Handling

| Error source | Typical HTTP status | Rollback? | Logged? | User impact |
|---|---:|---|---|---|
| DTO/pipe validation | 400 | No business transaction yet | Global filter/logger behavior | Request rejected with validation details. |
| Missing auth header | 401/guard response | No | Framework/filter dependent | Request rejected. |
| Invalid token signature | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | Security behavior cannot be relied on because active guard is header-only. |
| Missing account/event/mapping | 400/4xx or service exception | Yes when inside posting transaction | Global exception/correlation logging | Posting fails; source state should remain pending if same transaction. |
| Duplicate posting/payment | 4xx or service exception | Yes in transaction | Service/global logging | Duplicate blocked where check exists. |
| Fiscal period closed/missing | 4xx or service exception | Yes for attempted post | Service/global logging | Posting blocked. |
| Database error | 500 or mapped exception | QueryRunner rollback where owned | Global exception filter | Operation fails; cross-DB partial effects remain possible. |
| External service failure | 4xx/5xx or propagated error | Depends on caller | HTTP/logger behavior | Sync/auth may fail; retry policy NOT VERIFIED. |
| File upload/generation failure | 4xx/5xx | Depends on workflow | NOT VERIFIED | Slip/proof unavailable. |

[global-exception.filter.ts](alchem-accounts-api/src/common/exceptions/global-exception.filter.ts) is the central implementation surface; exact response shape/status mapping must be read for a definitive catalogue.

## 38. Status Lifecycles

```mermaid
stateDiagram-v2
  [*] --> SalesPending
  SalesPending --> SalesPosted
  SalesPosted --> SalesReversed
```

```mermaid
stateDiagram-v2
  [*] --> PurchasePending
  PurchasePending --> PurchasePosted
  PurchasePosted --> PurchaseReversed
```

```mermaid
stateDiagram-v2
  [*] --> READY_FOR_PAYMENT
  READY_FOR_PAYMENT --> PAYMENT_CREATED
  PAYMENT_CREATED --> BANK_SLIP_CREATED
  BANK_SLIP_CREATED --> IN_PROCESS
  IN_PROCESS --> PAID
  IN_PROCESS --> FAILED
```

```mermaid
stateDiagram-v2
  [*] --> AR_UNPAID
  AR_UNPAID --> AR_PARTIAL
  AR_PARTIAL --> AR_PAID
  AR_UNPAID --> AR_PAID
```

```mermaid
stateDiagram-v2
  [*] --> FiscalOpen
  FiscalOpen --> FiscalClosed
  FiscalClosed --> FiscalOpen: reopen
```

The exact enum names and every transition trigger must be taken from the DTO/entity/service source. The diagrams distinguish verified endpoint/workflow concepts from a complete status enum catalogue, which is **NOT VERIFIED** without that exhaustive read.

## 39. Business Rule Catalog

| Rule ID | Rule | Why required | Where implemented | Impact |
|---|---|---|---|---|
| AUTH-001 | Sign-in delegates to the user service. | Centralizes user authentication. | `AuthService`, `UserServiceClient`. | Token/context unavailable if it fails. |
| AUTH-002 | Requests are expected to carry `Authorization`. | Gate API access. | `RequireAuthHeaderGuard`, frontend Axios. | Header absence rejects request; token validity limitation remains. |
| FISCAL-001 | Posting uses company/fiscal context. | Keep entries in correct period. | Fiscal period and posting services. | Closed/missing period blocks posting. |
| COA-001 | Posting resolves configured accounts. | Avoid arbitrary account selection. | `AccountResolverService`. | Missing mapping blocks or misroutes posting. |
| POST-001 | Posting checks event and duplicates. | Prevent undefined or repeated journals. | `PostingEngineService`. | Duplicate accounting is rejected. |
| POST-002 | Journal must balance before GL post. | Preserve double-entry integrity. | Posting/journal builder path. | Unbalanced operation rolls back. |
| SALES-001 | Sales sync filters source readiness/posting state. | Do not post unapproved/already-posted invoices. | `SalesSyncService`. | Pending source remains unposted. |
| PURCHASE-001 | Purchase sync validates source readiness and supplier/currency context. | Ensure liability can be posted. | `PurchaseSyncService`. | Missing context blocks AP posting. |
| AR-001 | Receipt allocation is validated against available balances. | Prevent over-allocation. | `ReceiptValidationService`, `ReceiptAllocationService`. | Allocation fails or leaves unallocated balance. |
| AP-001 | Payment readiness validates supplier/bank/duplicate context. | Prevent duplicate or unpayable vouchers. | `SupplierPaymentService`, AP services. | Payment creation blocked. |
| FX-001 | FX rate/mapping is required for FX-dependent operations. | Produce correct base/gain/loss values. | FX services. | Missing rate/mapping blocks calculation/posting. |
| AUDIT-001 | Workflow changes may write technical/domain audit rows. | Preserve traceability. | Audit and feature services. | Coverage is not universal and must be confirmed. |

## 40. Formula and Calculation Catalog

| Calculation | Inputs | Output/use | Verification status |
|---|---|---|---|
| Base currency amount | Foreign amount and configured FX rate | Invoice/payment/revaluation base value | Formula direction must be confirmed in code. |
| Customer outstanding | Invoice, receipts, allocations, adjustments | AR state/aging/debtor balance | Service-specific implementation. |
| Supplier outstanding | AP invoices, payments, notes/adjustments | AP state/aging/supplier summary | Service-specific implementation. |
| Journal balance | Sum debits and sum credits | Posting acceptance | Balance validation is implemented; tolerance NOT VERIFIED. |
| Unallocated receipt | Receipt amount minus allocations | Advance/on-account balance | Exact formula/tolerance NOT VERIFIED. |
| Realized FX | Invoice and payment base values | Gain/loss amount | Exact sign convention NOT VERIFIED. |
| Report totals | GL/journal rows grouped by account/date/period | Trial balance/P&L/BS/cash flow | Exact aggregation/filter rules are service-specific. |
| Aging | Due/date/current date and outstanding | Aging buckets | Exact buckets/formula NOT VERIFIED. |

No formula is promoted to a guaranteed business contract when the implementation evidence is incomplete.

## 41. API Documentation

All routes default to `/api/v1` unless `API_PREFIX` changes it. Main controller groups:

| Controller/group | Routes |
|---|---|
| Auth | `POST /auth/signin` |
| AR | `GET /ar/customers`, customer detail, mapped banks, receipt CRUD/detail/confirm/allocate/approve, manual adjustment, aging |
| AP | suppliers/detail, supplier payments, create voucher, payment detail, slip generate/regenerate/info/download, proof upload, complete, aging |
| Journals | list/detail/update, receipt/payment/contra/manual vouchers, post, delete, reverse |
| GL | account balances, flat COA, account detail, voucher detail |
| COA | tree/create/update/delete/toggle active/toggle lock |
| Fiscal | list/current/detail/create/open current/close/reopen |
| Sync | purchase/sales/agent pending/count/detail/single/batch, full sync, reference sync, status/history/summary |
| FX | invoices, rates, validation, suggested/live rate, revaluation preview/post/reverse/history, mappings |
| Banks | company banks, master banks, currencies, mappings, auto-ledger, templates/assignments |
| Payables | agent invoices/payments, preview/create/international payment, slip, confirmation/regeneration |
| Reports | trial balance, P&L, cash flow, balance sheet, active period, account groups, debug |
| Cashier | STI expense list/confirm/summary/paid/detail/print |
| Expenses | `POST /accounting/expenses/:expenseId/book` |
| Audit | list/summary/export/detail |

Exact request DTO field lists, guards, response schemas, and status codes are in individual controller/DTO files. Internal/debug endpoints are included in this inventory and should not be omitted from deployment review.

## 42. Frontend-to-Backend Mapping

| Screen/feature | Client | Backend surface |
|---|---|---|
| Login | `Login.tsx`, auth context | `POST /auth/signin` |
| COA | accounting/COA feature | `/accounting/coa` |
| Journals/GL | general-ledger/voucher features | `/journals`, `/general-ledger` |
| Posting center | `accountingPostingApi.ts` | sync/posting routes |
| AR customers/receipts/aging | `ar-service.tsx`, AR features | `/ar/*` |
| AP suppliers/payments/aging | AP clients/features | `/ap/*` |
| Agent invoices/payments | agent/payment clients | `/agent-invoices`, `/agent-payments` |
| Reports | `trialBalanceApi.ts`, `profitLossApi.ts`, `cashFlowApi.ts` | `/reports/*` |
| FX | FX feature clients | `/fx/*` |
| Expenses/cashier | expense/cashier clients | `/accounting/expenses/*`, `/cashier/*` |
| Audit | `auditApi.ts` | `/audit/*` |
| Settings/fiscal | company/fiscal clients | `/company/*`, `/fiscal-periods/*` |

Verified mismatches:

- Frontend calls `/accounting/full-sync`; backend exposes `/accounting/sync/full`.
- Frontend calls `/trial-balance/account-groups`; backend exposes `/reports/account-groups`.
- Frontend calls `/fx/reports/runs`; no matching backend route found.
- Frontend calls `/ar/receipts/:id/pdf`; no matching AR PDF route found.
- Frontend attempts `DELETE /fx/daily-rates/:id`; no matching delete route found.
- Agent preview client calls `/accounting/sync/agent/:id/accounting-preview`; backend exposes `/agent-payments/accounting-preview`.
- Supplier ledger client calls `/ap/suppliers/:id/ledger`; no matching route found.
- Invoice bank client calls `/ap/invoices/:id/banks`; no matching route found.
- Cashier payment history returns an empty list because no backend endpoint is available.

## 43. Code-to-Database Mapping

| Domain | Entity/repository/service surface | Tables |
|---|---|---|
| Posting | `PostingEngineService`, journal builder, GL services | `accounting_event`, `accounting_event_mapping_line`, `journal_entries`, `journal_lines`, `general_ledger_entries` |
| COA | COA module/services/repositories | `chart_of_accounts` |
| AR | `ARService` and receipt/allocation/balance services | `ar_invoice_state`, `ar_receipts`, `ar_receipt_payment_details`, `ar_receipt_allocation`, `ar_unallocated_balance`, `ar_ledger`, `ar_debtor_account`, `ar_manual_adjustments`, `ar_audit_logs` |
| AP | AP/payment/ledger services | `ap_invoice_state`, `ap_payments`, `ap_ledger`, `ap_supplier_account`, `ap_supplier_summary`, `ap_payment_audit` |
| FX | FX rate/mapping/revaluation services | `fx_daily_rates`, `fx_rate_history`, `fx_account_mapping`, `fx_revaluation_run`, `fx_revaluation_lines`, `exchange_rates` |
| Banking | bank/company/slip services | `bank_master`, `bank_details`, `bank_ledger_mapping`, `bank_slip_templates`, `bank_slip_template_assignments` |
| Audit | audit services | `audit_logs`, domain audit tables |
| Expenses | expense/cashier/accounting services | `expense_claims`, `expense_vouchers`, `sti_expense_details`, `sti_expense_entries_audit` |
| Sync | sales/purchase/agent sync services | external source tables plus `accounting_sync_log` |

## 44. Data Ownership Matrix

| Data | System of record | Accounts representation | Direction |
|---|---|---|---|
| Users/auth identity | User service/Users DB | Auth context/JWT | Users -> Accounts |
| Company | Users/company domain | Company/fiscal context | Users -> Accounts |
| Customers | Sales DB | AR state/debtor mapping | Sales -> Accounts |
| Suppliers | Inventory/Purchase DB | AP state/supplier mapping | Inventory -> Accounts |
| Sales invoices | Sales DB | AR state, journals, GL | Sales -> Accounts; posting flag back |
| Purchase invoices | Inventory DB | AP state, journals, GL | Inventory -> Accounts; sync state back |
| Agent invoices | Inventory/source domain | AP/payment records | Source -> Accounts |
| Payments/receipts | Accounts workflow with source references | AR/AP tables, journal/GL | Accounts -> external/source where implemented |
| COA/journals/GL | Accounts DB | Native | Accounts-owned |
| FX rates | Configured FX source/Accounts setup | FX tables | Source/setup -> Accounts |
| Audit | Accounts DB/domain audit tables | Audit records | Accounts-owned |

## 45. Data Synchronization

```mermaid
flowchart LR
  Sales[Sales DB] --> Pending[Pending query]
  Inventory[Inventory DB] --> Pending
  Pending --> Validate[Eligibility/duplicate validation]
  Validate --> Post[Accounts posting]
  Post --> SyncLog[Accounting sync log]
  Post --> SourceFlag[Source posting/accounting status]
  Post --> Reporting[GL/AR/AP/reporting]
```

Sync is exposed as single, batch, pending, count, detail, full, and reference operations. No asynchronous queue implementation was found. Full-sync route is `/accounting/sync/full`; frontend route mismatch is recorded above.

## 46. Implementation vs Documentation Gap Analysis

| Area | Handover claim/theme | Actual evidence | Difference/risk | Action |
|---|---|---|---|---|
| Database schema | Database handover describes Accounts schema | `accounts.sql` absent; entity mappings exist | Cannot verify SQL constraints/columns completely | Supply schema dump or catalog export. |
| Authentication | JWT-protected API is implied | Active guard checks header; `jwt.guard.ts` empty | Token authenticity/authorization risk | Implement and test signature/claims/role validation. |
| Sync routes | Documentation/frontend names full sync | Backend `/accounting/sync/full`; frontend calls `/accounting/full-sync` | Feature can fail at runtime | Align route contract. |
| Reports | Frontend expects trial-balance/account-groups and FX report runs | Backend routes differ or are absent | Broken screens | Align clients/controllers or remove unsupported calls. |
| AR PDF | Frontend expects receipt PDF | No matching backend route found | Broken download action | Confirm intended feature and implement/disable. |
| Cashier history | Frontend presents payment history | Client returns empty list, no endpoint | Incomplete feature | Add endpoint or label unsupported. |
| Transactions | Handover may imply atomic workflows | Cross-DB and nested QueryRunner gaps exist | Partial commits/visibility issues | Pass QueryRunner consistently and define distributed-sync policy. |
| TypeORM schema | Config/env suggests synchronize capability | Live connection hard-codes `synchronize: false` | Runtime schema assumptions can drift | Use migrations or explicit deployment schema. |

The supplied DOCX files were treated as historical reference, not authority. Source code and an actual SQL dump would outrank prose documentation.

## 47. Known Limitations

- No `accounts.sql`, migrations, or checked-in authoritative DB schema was found.
- SQL-level constraints, indexes, defaults, nullability, and exact datatypes are unverified.
- Empty JWT guard and header-only guard are a material security concern.
- CORS is configured as wildcard origin with credentials enabled.
- Frontend/backend route mismatches listed in Section 42.
- Duplicate entity classes map to some same-named tables, including supplier/payment-waiting variants.
- `services.config.ts` is empty; URLs are supplied directly through environment configuration.
- Cross-database transactions are not atomic.
- Expense posting transaction propagation is not guaranteed by the visible calls.
- No queue/worker/retry architecture was found.
- Cashier payment history is a known frontend stub.
- Some modules/tables/entities appear legacy or duplicated; unused status cannot be established without runtime/query coverage.
- `reset.txt` is destructive and should not be run against production.
- Test coverage and production deployment/observability configuration are NOT VERIFIED.

## 48. Technical Debt

Priorities are: replace header-only authentication with verified JWT/role authorization; supply migrations/schema; align API contracts; centralize integration URLs; propagate transaction context; define idempotency keys and database uniqueness; remove duplicate entity mappings after confirming consumers; and add integration tests around posting, duplicate payments, fiscal locks, FX, and cross-database failure.

## 49. Security Considerations

- Secret values in `.env` are not copied here; they are `[REDACTED]`.
- Review JWT verification, role/company authorization, CORS, Swagger exposure, debug/report endpoints, file upload/download authorization, and payment-proof storage.
- Validate that user/company IDs and fiscal context are derived from verified claims rather than client-controlled headers/query values.
- Review SQL/query construction and external HTTP error handling for credential leakage.

## 50. Operational Considerations

Default backend port is `8282`; API prefix defaults to `api/v1`; Swagger is `/api/docs`. Backend database bootstrap runs before application startup. Storage directories must exist and be writable for slips/proofs/receipts. Monitor sync logs, posting history, audit output, failed external calls, and database transaction errors. Exact deployment topology, retention, backup, and alerting are NOT VERIFIED.

## 51. Developer Troubleshooting Guide

1. Confirm frontend `VITE_API_URL`, backend `API_PREFIX`, and the browser request path.
2. Check `Authorization` header and remember that current repository validation is header-only.
3. Confirm company and fiscal-period context is present.
4. For posting failures, inspect event/mapping, COA resolution, duplicate source state, balance, and fiscal-period status.
5. For AR/AP failures, inspect source identity, ledger mapping, outstanding state, bank/payment mode, and allocation/payment duplicates.
6. For FX failures, inspect currency pair/date/rate and gain/loss mapping.
7. Check correlation/log output and `accounting_sync_log` where applicable.
8. Do not use `reset.txt` except against disposable data.

## 52. Common Failure Scenarios

| Scenario | Likely cause | Evidence/action |
|---|---|---|
| Login appears accepted with malformed token | Header-only guard | Review JWT guard and auth configuration. |
| Full sync button fails | Route mismatch | Frontend `/accounting/full-sync` vs backend `/accounting/sync/full`. |
| Payment posts twice | Missing/weak idempotency or duplicate query | Check waiting id and supplier/invoice checks plus DB uniqueness. |
| Bank payment cannot generate slip | Missing bank mapping/template/currency | Inspect bank configuration services. |
| FX posting fails | Missing rate or account mapping | Inspect FX validation/history/mapping. |
| Report differs from ledger | Query includes unposted rows or uses different filters | Compare report service with GL service. |
| Expense partially commits | QueryRunner not propagated | Review `ExpenseAccountingService` call chain. |

## 53. Developer KT / Onboarding Guide

Start at `main.ts`, then `AppModule`/`AccountingModule`, then follow one complete path: `SalesSyncService` -> event mapping -> `PostingEngineService` -> journal/GL -> AR state. Next study AP payment lifecycle, fiscal validation, and `VoucherNumberService`. Use the frontend API clients to confirm actual consumer contracts. Before changing a table, obtain the live/schema dump because entity decorators are not sufficient proof of database constraints.

## 54. Important Files and Entry Points

- [alchem-accounts-api/src/main.ts](alchem-accounts-api/src/main.ts)
- [alchem-accounts-api/src/app.module.ts](alchem-accounts-api/src/app.module.ts)
- [alchem-accounts-api/src/modules/accounting/accounting.module.ts](alchem-accounts-api/src/modules/accounting/accounting.module.ts)
- [alchem-accounts-api/src/modules/accounting/posting/services/posting-engine.service.ts](alchem-accounts-api/src/modules/accounting/posting/services/posting-engine.service.ts)
- [alchem-accounts-api/src/modules/accounting/sync/controllers/sync.controller.ts](alchem-accounts-api/src/modules/accounting/sync/controllers/sync.controller.ts)
- [alchem-accounts-api/src/modules/accounting/ar/controllers/ar.controller.ts](alchem-accounts-api/src/modules/accounting/ar/controllers/ar.controller.ts)
- [alchem-accounts-api/src/modules/accounting/ap/controllers/ap.controller.ts](alchem-accounts-api/src/modules/accounting/ap/controllers/ap.controller.ts)
- [alchem-accounts-api/src/modules/accounting/payables/controllers/agent-payment.controller.ts](alchem-accounts-api/src/modules/accounting/payables/controllers/agent-payment.controller.ts)
- [alchem-accounts-api/src/modules/accounting/fx/controllers/fx.controller.ts](alchem-accounts-api/src/modules/accounting/fx/controllers/fx.controller.ts)
- [alchem-accounts-api/src/config/database.config.ts](alchem-accounts-api/src/config/database.config.ts)
- [alchem-accounts-api/src/common/guards/jwt.guard.ts](alchem-accounts-api/src/common/guards/jwt.guard.ts)
- [frontend/src/app/App.tsx](frontend/src/app/App.tsx)
- [frontend/src/lib/api.ts](frontend/src/lib/api.ts)

## 55. Glossary

- **AR**: Accounts Receivable.
- **AP**: Accounts Payable.
- **COA**: Chart of Accounts.
- **GL**: General Ledger.
- **FX**: Foreign exchange.
- **GRN**: Goods received note/readiness state used by purchase integration where configured.
- **Posting**: Conversion of an operational event into balanced journal and GL rows.
- **Dynamic account**: Account resolved from business identity such as customer, supplier, or bank.
- **On-account/advance**: Receipt value not allocated to a specific invoice.
- **QueryRunner**: TypeORM transaction/connection control object.

## 56. Final System Flow

```mermaid
flowchart TD
  User[User] --> Frontend[React frontend]
  Frontend --> Auth[Authentication and token context]
  Auth --> Context[Company / currency / fiscal context]
  Context --> Operational[Operational transaction or imported source]
  Operational --> Validation[DTO, eligibility, duplicate, period validation]
  Validation --> Event[Accounting event]
  Event --> Mapping[Mapping lines]
  Mapping --> Dynamic[Dynamic/static ledger resolution]
  Dynamic --> PostingContext[Posting context and amount resolution]
  PostingContext --> Lines[Debit / credit construction]
  Lines --> Balanced[Balance validation]
  Balanced --> Journal[Journal entry]
  Journal --> JournalLines[Journal lines]
  JournalLines --> GL[General ledger]
  GL --> State[AR / AP / source posting state]
  State --> Audit[Audit and sync history]
  Audit --> Reports[Reports and drill-down]
```

## 57. Open Questions / Items To Be Confirmed

1. Provide `accounts.sql` or a live catalog export to complete the requested column-by-column SQL dictionary.
2. What exact DB engines, versions, isolation levels, and connection names are deployed?
3. Is JWT verification intentionally delegated elsewhere, or is the empty/header-only guard a defect?
4. Which roles and company/fiscal claims are authoritative for authorization?
5. What are the exact accounting event names/mappings and tax-zero behavior?
6. What exact status enums and transition guards apply to sales, purchase, agent, AR, AP, expense, voucher, and FX flows?
7. What are the exact FX direction, inversion, rounding, and realized gain/loss formulas?
8. Are source status updates and Accounts posting intended to be eventually consistent across databases?
9. Which frontend route mismatches are obsolete versus missing backend functionality?
10. Which duplicated entities/tables/columns are legacy and safe to remove?
11. What is the required audit retention and mandatory coverage matrix?
12. What retry, timeout, idempotency, backup, monitoring, and disaster-recovery guarantees exist in deployment?

---

**Quality review result**: The requested single deliverable was created without modifying application source, database files, configuration, or existing documentation. Every discovered major subsystem is represented; schema facts unavailable because `accounts.sql` is absent are explicitly marked rather than inferred. 
