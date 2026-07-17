# ALCHEM INDUSTRIES ENTERPRISE SYSTEM
## ALCHEM ACCOUNTS ERP — COMPLETE END USER MANUAL
**System Version**: 1.0  
**Classification**: Proprietary & Confidential  
**Date**: 17-July-2026  
**Prepared By**: Senior ERP Functional Consultant & Enterprise Documentation Specialist  
**Prepared For**: Finance Managers, Accountants, Accounts Payable Specialists, Accounts Receivable Specialists, Auditors, and System Administrators  

---

## DOCUMENT CONTROL & REVISION HISTORY

| Version | Date | Author | Description | Approved By |
|---|---|---|---|---|
| 1.0 | 17-Jul-2026 | ERP Documentation Specialist | Initial Release of Complete End User Manual | Finance Committee |

### APPROVAL TABLE

| Name | Role | Signature | Date |
|---|---|---|---|
| Rajesh Sharma | Chief Financial Officer | *Approved via ERP Release Workflow* | 17-Jul-2026 |
| Dr. Sarah Jenkins | Director of Enterprise Applications | *Approved via ERP Release Workflow* | 17-Jul-2026 |

### CONFIDENTIALITY STATEMENT
*The information contained in this document is the intellectual property of Alchem Industries. It is intended solely for the use of authorized personnel. Unauthorized distribution, copying, or disclosure of this document is strictly prohibited and subject to legal actions under corporate compliance agreements.*

---

# TABLE OF CONTENTS
1. [CHAPTER 1: INTRODUCTION](#chapter-1-introduction)
   - 1.1 Purpose of the Manual
   - 1.2 System Overview & 4-Database Architecture
   - 1.3 Business Objectives & Performance Benefits
   - 1.4 Target Users & Access Roles
   - 1.5 System Requirements & Supported Browsers
   - 1.6 Terminology & Frequently Used Terms
2. [CHAPTER 2: GETTING STARTED](#chapter-2-getting-started)
   - 2.1 Login Process & Security Protocols
   - 2.2 Password Policy & Retrieval Procedures
   - 2.3 Dashboard Overview & Quick Actions
   - 2.4 Navigation Menus & Interface Layout
   - 2.5 Profile, Notification Bell, & Preferences
   - 2.6 Session Timeout & Logout Procedures
3. [CHAPTER 3: SYSTEM NAVIGATION & UTILITIES](#chapter-3-system-navigation--utilities)
   - 3.1 Menus, Submenus, & Collapsible Sections
   - 3.2 Sorting, Filtering, and Pagination Controls
   - 3.3 Import, Export, & Print Operations
   - 3.4 Search Systems (Basic & Advanced Filters)
4. [CHAPTER 4: MODULE-WISE USER MANUAL (SCREEN & FIELD SPECIFICATIONS)](#chapter-4-module-wise-user-manual-screen--field-specifications)
   - 4.1 Dashboard Module
   - 4.2 Chart of Accounts (COA) Module
   - 4.3 General Ledger (GL) Module
   - 4.4 Vouchers Module
     - 4.4.1 Vouchers List Screen
     - 4.4.2 New Journal Voucher Modal
     - 4.4.3 New Contra Voucher Modal
     - 4.4.4 New Payment Voucher Modal
     - 4.4.5 New Receipt Voucher Modal
     - 4.4.6 New Credit Note Voucher Modal
     - 4.4.7 New Debit Note Voucher Modal
     - 4.4.8 Voucher Details Dialog
   - 4.5 Posting Center (Sync) Module
     - 4.5.1 Posting Center Main Dashboard Screen
     - 4.5.2 Purchase Invoices Posting Sub-screen
     - 4.5.3 Sales Invoices Posting Sub-screen
     - 4.5.4 Sync History & Failed Postings Screens
   - 4.6 Accounts Payable (AP) Module
     - 4.6.1 Suppliers List Screen
     - 4.6.2 Supplier Detail Page
     - 4.6.3 Add Payment Form Page
     - 4.6.4 Supplier Payments History Grid
     - 4.6.5 AP Aging Report Page
   - 4.7 Accounts Receivable (AR) Module
     - 4.7.1 Debtors List Screen
     - 4.7.2 Customer Detail & Invoices Page
     - 4.7.3 Receive Payment Modal
     - 4.7.4 Receipts History Screen
     - 4.7.5 AR Aging Report Page
   - 4.8 Expenses Module
     - 4.8.1 Expense Claims Dashboard Screen
     - 4.8.2 Manual Expense Creation Form
     - 4.8.3 Agent Invoices & STI Invoices Sync Grids
   - 4.9 Financial Reports Module
     - 4.9.1 Trial Balance Report Screen
     - 4.9.2 Profit & Loss Report Screen
     - 4.9.3 Balance Sheet Report Screen
     - 4.9.4 Cash Flow Statement Report Screen
   - 4.10 Foreign Exchange (FX) & Currencies Module
     - 4.10.1 FX Rates Management & Timeline
     - 4.10.2 FX Revaluation Run Form
     - 4.10.3 FX Daily Rates Bulk Edit Modal
   - 4.11 Audit Trail Module
   - 4.12 Settings Module
     - 4.12.1 General Info tab
     - 4.12.2 Currencies tab
     - 4.12.3 Fiscal Periods tab
     - 4.12.4 Payment Modes tab
     - 4.12.5 Company Banks tab
     - 4.12.6 Accounting Events tab
     - 4.12.7 Payment Mode Ledgers tab
     - 4.12.8 Bank Ledger Mapping tab
     - 4.12.9 FX Mapping tab
5. [CHAPTER 5: STEP-BY-STEP BUSINESS WORKFLOWS](#chapter-5-step-by-step-business-workflows)
   - 5.1 Create Supplier (Inventory Sync Integration)
   - 5.2 Update Supplier Records
   - 5.3 Create Payment Request (Draft AP Payment)
   - 5.4 Approve Payment Request
   - 5.5 Generate Bank Slip PDF
   - 5.6 Upload SWIFT Bank Confirmation File
   - 5.7 Complete Supplier Payment Workflow (Final posting)
   - 5.8 Customer Invoicing & Sales Sync
   - 5.9 Customer Receipt Creation
   - 5.10 Allocate Receipt to Customer Invoices
   - 5.11 Create Manual Journal Entry (Draft Voucher)
   - 5.12 Post Transaction Voucher to General Ledger
   - 5.13 Chart of Accounts - Add Postable Account
   - 5.14 Run Foreign Exchange (FX) Revaluation
   - 5.15 Reopen and Close Fiscal Periods
   - 5.16 Sync and Generate Trial Balance Report
   - 5.17 Generate Balance Sheet Statement
   - 5.18 Generate Profit & Loss (P&L) Statement
   - 5.19 Extract System Audit Report Diffs
   - 5.20 Employee Expense Entry & Sync
6. [CHAPTER 6: FINANCIAL REPORTS INTERPRETATION](#chapter-6-financial-reports-interpretation)
7. [CHAPTER 7: ERROR RESOLUTION & FAQS](#chapter-7-error-resolution--faqs)
8. [CHAPTER 8: BEST PRACTICES & GLOSSARY](#chapter-8-best-practices--glossary)
9. [CHAPTER 9: APPENDICES](#chapter-9-appendices)

---

# CHAPTER 1: INTRODUCTION

## 1.1 Purpose of the Manual
This manual serves as the primary operational reference for the Alchem Accounts ERP system. It provides comprehensive, step-by-step documentation designed to enable end users—from junior entry clerks to senior auditors and finance managers—to operate the system efficiently and in compliance with corporate accounting policies.

## 1.2 System Overview & 4-Database Architecture
Alchem Accounts is an enterprise-grade double-entry financial accounting platform. Built to support multi-company, multi-currency, and multi-database business structures, it consolidates financial information in real-time while integrating with separate inventory, sales, and user databases.

```mermaid
graph TD
    A[React Frontend App] -->|JSON/REST API| B[NestJS Backend API Gateway]
    B -->|TypeORM Connection| C[(Accounts DB - GL, AP, AR)]
    B -->|TypeORM Connection| D[(Inventory DB - Suppliers, POs)]
    B -->|TypeORM Connection| E[(Sales DB - Customers, Invoices)]
    B -->|TypeORM Connection| F[(Users DB - Auth, Master Banks)]
```

The system segregates data across **four specialized databases** to maintain performance, security, and clear ownership:
1. **Accounts DB (Primary)**: Stores General Ledger entries, journal entries, vouchers, currency mappings, and transaction logs.
2. **Users DB**: Stores user profiles, authentication tokens, roles, and master company bank accounts.
3. **Inventory DB (Read-Only)**: Holds supplier records, purchase orders, and goods receipt notes (GRNs) imported via sync.
4. **Sales DB (Read-Only)**: Holds customer files, sales orders, and Sales Tax Invoices (STIs).

## 1.3 Business Objectives & Performance Benefits
- **Automated GL Posting**: Reduces manual journal entries by automatically posting transactions via pre-configured accounting event mappings.
- **Strict Double-Entry Enforcement**: The system strictly validates that all debit entries equal credit entries before posting, preventing imbalanced books.
- **Immutable Audit Trails**: Every transaction creation, modification, approval, or deletion is logged with user identity and timestamp details for audit compliance.
- **Consolidated Cash Position**: Provides real-time tracking of payable and receivable amounts, current bank balances, and FX gains or losses.

## 1.4 Target Users & Access Roles
The system accommodates several roles, each configured with specific access profiles:
- **Finance Managers**: Access to settings, fiscal period locking, chart of accounts management, and revaluation approval.
- **Accountants**: Manage manual journal entries, contra entries, and report verification.
- **AP Specialists**: Register supplier invoices, generate bank slips, upload proof of payment, and review payables.
- **AR Specialists**: Record customer payments, apply allocations, track unapplied balances, and monitor collections.
- **Auditors**: Read-only access to ledger screens, trial balances, and transaction logs.
- **Administrators**: Maintain company banks, currency rates, payment modes, and user permissions.

## 1.5 System Requirements & Supported Browsers
The client portal is a responsive web application designed for:
- Google Chrome (Version 100+)
- Microsoft Edge (Version 100+)
- Mozilla Firefox (Version 100+)
- Apple Safari (Version 15+)
- Minimum Screen Resolution: 1280 x 800 pixels (1920 x 1080 recommended for optimal ledger grids viewing).

## 1.6 Terminology
- **AP (Accounts Payable)**: Obligations of the company to pay suppliers for goods or services.
- **AR (Accounts Receivable)**: Amounts owed to the company by clients for sold products or services.
- **COA (Chart of Accounts)**: A structured list of all financial accounts used to record transactions in the General Ledger.
- **GL (General Ledger)**: The central record of all financial transactions of the company.
- **Voucher**: An internal accounting document that represents a transaction (e.g. Journal, Payment, Receipt, Contra, Reversal).
- **FX (Foreign Exchange)**: The system's multi-currency rate mappings and revaluation mechanisms.
- **UTR (Unique Transaction Reference)**: A unique reference number assigned to a bank transfer.

---

# CHAPTER 2: GETTING STARTED

## 2.1 Login Process & Security Protocols
To access Alchem Accounts, navigate to your company's instance URL (e.g., `https://accounts.alchem.com`).

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant UsersDB
    User->>Frontend: Enter Email & Password
    Frontend->>UsersDB: Request Token (/auth/signin)
    alt Correct Credentials
        UsersDB-->>Frontend: Return JWT Token
        Frontend->>Frontend: Save Token to LocalStorage
        Frontend->>User: Redirect to Dashboard
    alt Invalid Credentials
        UsersDB-->>Frontend: Return 401 Unauthorized
        Frontend->>User: Show Error: "Invalid email or password"
    end
```

### Step-by-Step Login:
1. Enter your corporate email address in the **Email** field.
2. Enter your password in the **Password** field (characters are masked for security).
3. (Optional) Check the **Remember Me** box to keep your username populated.
4. Click **Login**. Upon success, you are redirected to the Dashboard.

## 2.2 Password Policy & Retrieval Procedures
- **Policy**: Passwords must contain a minimum of 8 characters, including at least one uppercase letter, one lowercase letter, one number, and one special character (e.g. `@`, `#`, `!`).
- **Forgotten Password**: In case of lost credentials, click the "Forgot Password" link below the login box to initiate a verification email from your administrator.

## 2.3 Dashboard Overview & Quick Actions
Upon login, you are presented with the system dashboard:
1. **GL Summary Card**: Displays Total Debits, Total Credits, and Net Balance for the current fiscal period.
2. **AP Summary Card**: Displays outstanding payable invoices, pending payments, and amount paid this month.
3. **AR Summary Card**: Displays outstanding receivables, pending receipts, and collected amount this month.
4. **Quick Actions Panel**: Direct shortcuts to add payments, receive payments, or generate journal vouchers.
5. **Recent Transactions Grid**: Lists the 10 latest posted transactions across all ledger accounts.

## 2.4 Navigation Menus & Interface Layout
Once logged in, the interface is split into three main regions: the **Header**, the **Sidebar**, and the **Main Canvas**.

```
┌────────────────────────────────────────────────────────────────────────┐
│ [Logo]             [Fiscal Period: FY 2026 ▾]        [Notify] [Profile]│
├──────────────┬─────────────────────────────────────────────────────────┤
│ ❖ Dashboard  │                                                         │
│ ❖ Accounting │                                                         │
│   - COA      │                                                         │
│   - GL       │                                                         │
│   - Vouchers │                   MAIN CANVAS                           │
│   - FX Reval │                                                         │
│ ❖ Debtors    │                                                         │
│ ❖ Suppliers  │                                                         │
│ ❖ Reports    │                                                         │
│ ❖ System     │                                                         │
└──────────────┴─────────────────────────────────────────────────────────┘
```

- **Sidebar (Navigation Menu)**: Grouped into functional folders:
  - **Accounting**: Chart of Accounts, General Ledger, Vouchers, FX Revaluation, Posting Center.
  - **AR Receivables**: Debtors, Receipts, AR Aging.
  - **Payables**: Suppliers, Supplier Payments, AP Aging.
  - **Expenses**: Agent Invoices, STI Invoices.
  - **Reports**: Trial Balance, Profit & Loss, Balance Sheet, Cash Flow.
  - **System**: Audit Trail, Settings.
- **Header**: Includes:
  - **Fiscal Period Selector**: Displays the active period. Clicking the dropdown allows switching between open periods.
  - **Notification Bell**: Displays system-wide status alerts (e.g. successful syncs, pending payment approvals).
  - **Profile Menu**: User profile edit and logout.
- **Main Canvas**: The primary area where grids, forms, and reports render.

## 2.5 Profile, Notification Bell, & Preferences
- **Notification Bell**: Highlights active alerts, such as background posting sync errors, fiscal year lock updates, or pending payment authorizations.
- **User Preferences**: Located by clicking on your Profile icon in the top right corner and selecting **Preferences**:
  - **Format Decimals**: Choose the decimal precision for monetary figures (Default: `2`).
  - **Thousands Separator**: Toggle showing commas in amounts (e.g. `1,000,000.00` vs `1000000.00`).
  - **Color Theme**: Switch between light and dark visual themes.

## 2.6 Session Timeout & Logout Procedures
- **Timeout**: The secure session automatically expires after 60 minutes of inactivity. The screen locks, requiring re-authentication.
- **Manual Logout**: Click your Profile icon in the top right corner and select **Logout** to immediately clear active tokens and exit.

---

# CHAPTER 3: SYSTEM NAVIGATION & UTILITIES

## 3.1 Menus, Submenus, & Collapsible Sections
- **Sidebar**: The navigation bar is collapsible via the menu icon in the header. Sub-items are nested under collapsible section folders.
- **Breadcrumbs**: Paths like `Home > Payables > Suppliers` are displayed in the header. Clicking on a breadcrumb item navigates back to that parent folder screen.
- **Tabs**: Used within forms and settings to group related details (e.g. Invoices, Payments, and Aging tabs within Supplier detail screens).

## 3.2 Sorting, Filtering, and Pagination Controls
- **Column Sorting**: Click a column header with arrow indicators to toggle sorting order (Ascending, Descending, or Unsorted).
- **Filters**: Located on grid header rows or page toolbars. Select filter checkboxes or input parameters to immediately refine the dataset.
- **Pagination**: Grid controls at the bottom right let users navigate pages and choose page sizes (`10`, `20`, `50`, or `100` records per page).

## 3.3 Import, Export, & Print Operations
- **Export CSV/Excel**: Generates a formatted spreadsheet of the current data matching any active filters.
- **Export PDF**: Invokes backend formatting engines to download document copies (e.g., payment vouchers, invoices, or reports).
- **Print**: Pressing `Ctrl + P` or clicking the Print icon loads standard, landscape-optimized styles to clean the page for paper or print-to-PDF drivers.

## 3.4 Search Systems (Basic & Advanced Filters)
- **Basic Search**: Direct search inputs check codes, reference numbers, or names dynamically as you type.
- **Advanced Search**: Clicking the Filter drawer exposes additional options, such as amount ranges, status checkboxes, currency selectors, and exact posting dates.

---

# CHAPTER 4: MODULE-WISE USER MANUAL (SCREEN & FIELD SPECIFICATIONS)

## 4.1 Dashboard Module
- **Purpose**: Displays a real-time health summary of company accounts.
- **Who Uses It**: Finance Managers, Administrators, Accountants.
- **Navigation Path**: Click **Dashboard** at the top of the sidebar navigation.

### Screen Layout Description:
At the top, four summary cards display key figures: GL Net Balance, Total Payables, Total Receivables, and current cash balances. Below, the left column displays a table of recent transactions, while the right column shows a list of quick actions and a line chart of the cash balance trend.

### KPI Cards & Summaries:
- **Net GL Balance**: Total debits minus total credits.
- **Payables Summary**: Outstanding bills awaiting payment approval.
- **Receivables Summary**: Total open customer balances due for collection.
- **Cash Position**: Consolidated balances of company bank accounts.

---

## 4.2 Chart of Accounts (COA) Module
- **Purpose**: Organizes the company's ledger accounts into a clean hierarchy.
- **Who Uses It**: Finance Managers and Accountants.
- **Navigation Path**: `Sidebar > Accounting > Chart of Accounts`

### Screen Layout Description:
The screen features a split layout. The left sidebar contains a searchable, collapsible tree structure of accounts. Group accounts are identified by folder icons; postable accounts are shown with file icons. Clicking any account displays its profile form on the right.

### Field-by-Field Explanations:
- **Account Code**: Unique identifier. Numeric code conforming to the COA structure (e.g., "1101"). *Mandatory. Editable only on creation. Minimum 3 digits.*
- **Account Name**: Describtive account name. *Mandatory. Editable. Example: "Petty Cash India Office".*
- **Account Type**: Group category. Dropdown options: `Asset`, `Liability`, `Equity`, `Income`, `Expense`. *Mandatory. Read-only after creation.*
- **Normal Balance**: Standard increase side. Dropdown options: `Debit`, `Credit`. *Mandatory. Determines normal balance calculations.*
- **Allow Posting**: Direct entry flag. Toggle checkbox. If checked, GL vouchers can directly select this account. If unchecked, the account is a structural group. *Mandatory.*
- **Is Group**: Structural parent flag. Toggle checkbox. If checked, acts as folder. *Default: False.*
- **Is Locked**: Freeze posting flag. Toggle checkbox. If checked, prevents any new journal lines from using this account. *Default: False.*
- **Currency**: Reporting currency. Dropdown of active currencies (e.g., `INR`, `USD`). *Optional. Default: INR.*

### Buttons & UI Operations:
- **Add Child Account**: Enabled when a group account is selected on the tree. Opens a blank creation form prefilled with the parent account field.
- **Save Account**: Saves changes or creates the account. Validates that the code is unique and matches the parent type structure.
- **Delete Account**: Enabled if the account contains no posted transactions and is not a default control account. Prompts confirmation.

---

## 4.3 General Ledger (GL) Module
- **Purpose**: Central ledger view of posted entries and account history.
- **Who Uses It**: Accountants, Auditors.
- **Navigation Path**: `Sidebar > Accounting > General Ledger`

### Screen Layout Description:
Split-screen layout. The left column shows the searchable chart of accounts tree. Clicking a postable account displays its transaction grid on the right. The top bar contains filter options (dates, voucher types, amount range).

### Grid Columns & Actions:
- **Date**: Date of entry. Sortable.
- **Particulars**: Ledger account description. Searchable.
- **Voucher Type**: Classification (e.g. `PAYMENT`, `RECEIPT`, `JOURNAL`). Filterable.
- **Voucher No**: Internal sequence number. Drill-down link opens the full source voucher.
- **Debit / Credit**: Numerical currency values.
- **Balance**: Calculated running total of the ledger account.

---

## 4.4 Vouchers Module
- **Purpose**: Create, edit, and post manual transaction records.
- **Who Uses It**: Accountants.
- **Navigation Path**: `Sidebar > Accounting > Vouchers`

### 4.4.1 Vouchers List Screen
- **Purpose**: Displays all registered transaction drafts and posted vouchers.
- **Screen Layout**: Renders a filter toolbar at the top and a structured list grid below. The rightmost column on each row provides a dropdown context action button.
- **Fields & Filters**:
  - *Search*: Text box searching for voucher numbers or particulars.
  - *Voucher Type Filter*: Select dropdown options (`Receipt`, `Payment`, `Contra`, `Journal`, `Reversal`, etc.).
  - *Status Filter*: Filter by `Draft` or `Posted` records.
  - *Date Range*: Date picker to select a date range.
- **Buttons**:
  - *New Voucher*: Opens a dropdown list of voucher types to select and load a creation form.
  - *Export CSV*: Downloads a spreadsheet matching the current filters.
- **Grid Columns**:
  - *Date*: Date the voucher was saved.
  - *Voucher No*: Generated sequence number.
  - *Type*: Color-tagged type name (e.g. green tag for `RECEIPT`).
  - *Particulars*: Summary of mapped accounts.
  - *Amount*: Total debit/credit value.
  - *Source*: Origin tag (`MANUAL` or external synced module name).
  - *Status*: Tag indicating whether a voucher is a draft or posted.
- **Actions Menu Options**:
  - *View Details*: Opens the voucher detailed breakdown modal.
  - *Edit*: Enabled for Drafts only. Opens the voucher update form modal.
  - *Post*: Enabled for Drafts only. Prompts confirmation to post the entry directly to the GL ledger.
  - *Delete*: Enabled for Drafts only. Prompts confirmation and deletes the draft.
  - *Reverse*: Enabled for Posted vouchers only. Prompts confirmation to create a balancing offset reversing journal voucher.

### 4.4.2 New Journal Voucher Modal
- **Purpose**: Create manual double-entry accounting adjustments.
- **Fields**:
  - *Voucher Date*: Calendar date select. *Mandatory. Enforces active fiscal period date ranges.*
  - *Reference*: Optional reference string. *Optional.*
  - *Narration*: Corporate description note. *Mandatory.*
- **Voucher Lines Grid**:
  - *Dr/Cr Dropdown*: Selects `Dr` (Debit) or `Cr` (Credit) behavior.
  - *Particulars Select*: Searchable list of postable ledger accounts. *Mandatory.*
  - *Amount Input*: Decimal currency value. *Mandatory. Must be positive.*
  - *Line Narration*: Optional line-level note.
- **Valuation Rules**:
  - Total Debits must equal Total Credits before submission. Difference status indicator at the bottom must display `0.00` in green.
  - A minimum of 2 rows must be populated with postable accounts and positive values.

### 4.4.3 New Contra Voucher Modal
- **Purpose**: Process transfer entries between cash and bank accounts.
- **Fields**:
  - *Voucher Date*: Transaction date. *Mandatory.*
  - *From Account (Credit)*: Source Bank or Cash ledger dropdown. *Mandatory.*
  - *To Account (Debit)*: Destination Bank or Cash ledger dropdown. *Mandatory.*
  - *Amount*: Numeric value of transfer. *Mandatory. Must be positive.*
  - *Reference*: Optional transaction identifier.
  - *Narration*: Description of transfer. *Mandatory.*
- **Valuation Rules**:
  - Both From and To accounts must be active asset ledgers mapped to bank or cash accounts.
  - Source ledger must contain sufficient balance to complete the transaction.

### 4.4.4 New Payment Voucher Modal
- **Purpose**: Log direct expenses or manual payments to accounts outside the purchase module.
- **Fields**:
  - *Voucher Date*: Calendar date select. *Mandatory.*
  - *Paid To Account (Debit)*: Target account dropdown. *Mandatory.*
  - *Cash/Bank Account (Credit)*: Source cash/bank asset ledger dropdown. *Mandatory.*
  - *Amount*: Transfer amount. *Mandatory. Must be positive.*
  - *Payment Method*: Dropdown options: `Bank`, `Cash`, `Cheque`, `Online`. *Mandatory.*
  - *Instrument No / Cheque No*: Reference identifier. *Mandatory if method is Cheque or Online.*
  - *Instrument Date*: Date printed on the check or online transaction date. *Mandatory for bank methods.*
  - *Narration*: Detailed description of payment. *Mandatory.*
- **Valuation Rules**:
  - Enforces positive values. Source cash/bank ledger must contain sufficient balance.

### 4.4.5 New Receipt Voucher Modal
- **Purpose**: Log direct revenue collections or manual deposits into bank/cash accounts.
- **Fields**:
  - *Voucher Date*: Receipt date. *Mandatory.*
  - *Received From Account (Credit)*: Source revenue or debtor account dropdown. *Mandatory.*
  - *Cash/Bank Account (Debit)*: Target bank or cash asset ledger dropdown. *Mandatory.*
  - *Amount*: Collected amount. *Mandatory. Must be positive.*
  - *Payment Mode*: Dropdown mode select. *Mandatory.*
  - *Instrument No / Ref*: Reference string. *Optional.*
  - *Narration*: Corporate description. *Mandatory.*
- **Valuation Rules**:
  - Enforces positive values. Enforces postable target ledgers.

### 4.4.6 New Credit Note Voucher Modal
- **Purpose**: Adjust receivable amounts due from a debtor.
- **Fields**:
  - *Voucher Date*: Date of adjustment. *Mandatory.*
  - *Customer Account (Credit)*: Target debtor account dropdown. *Mandatory.*
  - *Offset Account (Debit)*: Sales Returns or Revenue Adjustment ledger dropdown. *Mandatory.*
  - *Amount*: Credit adjustment amount. *Mandatory.*
  - *Reference Invoice*: Open invoice reference to adjust. *Optional.*
  - *Narration*: Description of credit note context. *Mandatory.*

### 4.4.7 New Debit Note Voucher Modal
- **Purpose**: Adjust payable amounts due to a supplier.
- **Fields**:
  - *Voucher Date*: Date of adjustment. *Mandatory.*
  - *Supplier Account (Debit)*: Target supplier account dropdown. *Mandatory.*
  - *Offset Account (Credit)*: Purchase Returns or Expense Adjustment ledger dropdown. *Mandatory.*
  - *Amount*: Debit adjustment amount. *Mandatory.*
  - *Reference Invoice*: Supplier bill reference. *Optional.*
  - *Narration*: Description of debit note context. *Mandatory.*

### 4.4.8 Voucher Details Dialog
- **Purpose**: Review complete details of a transaction voucher, its audit trail, and actions.
- **Screen Layout**: Opens in a modal overlay showing the header details (Voucher No, Date, Type, Narration, Posted By status, Posting Date) at the top. Below, a table displays all journal lines. The bottom section displays the chronological audit log.
- **Buttons**:
  - *Close*: Closes the modal.
  - *Print*: Formats the details into a landscape layout and opens the print window.
  - *Export PDF*: Triggers a NestJS download api to save a PDF voucher slip.
  - *Reverse Voucher*: Enabled for posted vouchers. Opens a confirmation dialog to post an reversing journal.

---

## 4.5 Posting Center (Sync) Module
- **Purpose**: Sync pending invoices from external databases and post them to the General Ledger.
- **Who Uses It**: System Administrators, Accountants.
- **Navigation Path**: `Sidebar > Accounting > Posting Center`

### 4.5.1 Posting Center Main Dashboard Screen
- **Purpose**: Displays KPI indicators of transaction queues and database sync health.
- **Screen Layout**: Standard page. Displays KPI statistic widgets at the top. Below, a tab panel groups data tables.
- **KPI Indicators**:
  - *Pending Purchases*: Count of supplier invoices waiting in the Inventory DB.
  - *Pending Sales*: Count of customer invoices waiting in the Sales DB.
  - *Engine Status*: Displays `HEALTHY` (green badge), `DEGRADED` (yellow warning), or `ERROR` (red warning) status.
- **Buttons**:
  - *Post Pending Purchases*: Syncs and processes pending purchase entries.
  - *Post Pending Sales*: Syncs and processes pending sales entries.
  - *Full Sync (All)*: Triggers both sync pipelines sequentially.
  - *Refresh*: Re-fetches the database queue sizes.

### 4.5.2 Purchase Invoices Posting Sub-screen
- **Purpose**: Lists purchase invoices waiting in the Inventory DB to post to the AP ledger.
- **Grid Columns**:
  - *Invoice ID*: External unique reference code.
  - *Supplier Name*: Supplier registered details.
  - *Invoice No*: Supplier bill reference number.
  - *Invoice Date*: Date of invoice.
  - *Amount*: Total bill value.
  - *Currency*: Billing currency (e.g. `INR`, `USD`).
  - *Status*: Tag indicating whether a record is pending or sync has failed.
  - *Action*: Click **Sync Item** to manually post a single invoice, or select checkboxes to post multiple items in a batch.

### 4.5.3 Sales Invoices Posting Sub-screen
- **Purpose**: Lists sales tax invoices waiting in the Sales DB to post to the AR ledger.
- **Grid Columns**:
  - *Invoice ID*: Sales database reference code.
  - *Customer Name*: Registered debtor details.
  - *Invoice No*: Tax invoice number.
  - *Invoice Date*: Date of sale.
  - *Amount*: Total invoice value.
  - *Currency*: Billing currency.
  - *Status*: Tag indicating whether a record is pending or sync has failed.
  - *Action*: Click **Sync Item** to post a single invoice, or select checkboxes to post multiple items in a batch.

### 4.5.4 Sync History & Failed Postings Screens
- **Purpose**: Logs batch history and details posting failures.
- **Grid Columns (Posting History)**:
  - *Sync Date & Time*: Exact timestamp of run.
  - *Module Type*: Shows `PURCHASE_SYNC` or `SALES_SYNC`.
  - *Total Invoices*: Total batch size.
  - *Succeeded*: Success count.
  - *Failed*: Failure count.
  - *Executed By*: User email.
- **Grid Columns (Failed Postings)**:
  - *Invoice No*: Original invoice reference.
  - *Type*: Sync module origin.
  - *Date*: Original transaction date.
  - *Error Description*: Detailed error message from the posting engine (e.g., `Supplier key 1023 has no mapped GL account`).
  - *Retry Action*: Click **Retry** after resolving mapping parameters.

---

## 4.6 Accounts Payable (AP) Module
- **Purpose**: Manage supplier database registries, invoice states, and payment flows.
- **Who Uses It**: AP Specialists, Finance Officers.
- **Navigation Path**: `Sidebar > Payables > Suppliers` or `/payables/supplier-payments`

### 4.6.1 Suppliers List Screen
- **Purpose**: Main directory listing active suppliers and outstanding balances.
- **Screen Layout**: Table layout with collapsible filters and a toolbar.
- **Fields & Filters**:
  - *Search*: Quick search box for supplier names or codes.
  - *Category Filter*: Dropdown to choose between `All`, `Domestic`, or `International`.
  - *Outstanding Balance Filter*: Filter options: `All`, `Positive Balances`, `Zero Balance`, `Over Credit Limit`.
- **Buttons**:
  - *Export CSV*: Generates a supplier list spreadsheet.
  - *Refresh*: Re-fetches supplier balances from the database.
- **Grid Columns**:
  - *Supplier*: Link showing supplier name. Clicking the link opens the Supplier Detail page.
  - *Contact*: Contact number or email address.
  - *Category*: Tag showing category (`Domestic` or `International`).
  - *Outstanding*: Total outstanding balance. Bold formatting is applied for positive balances.
  - *CCY*: Default currency tag.
  - *Bills*: Number of open unpaid invoices.
  - *Last Activity*: Date of last transaction.
  - *Actions*: Context menu offering **Make Payment** or **View Ledger**.

### 4.6.2 Supplier Detail Page
- **Purpose**: Detailed supplier view showing contact details, invoice tables, payment records, and aging analysis.
- **Screen Layout**: Header displaying outstanding balance and category widgets. Main panel uses tabs to organize details:
  - *Invoices Tab*: Lists all invoices with fields: Invoice No, Date, Net Amount, Paid, Outstanding, and status color tags (`OPEN`, `PARTIAL`, `PAID`). Action buttons allow adding payment allocations.
  - *Payments Tab*: Lists payment history logs with details on banks and slip URLs.
  - *Aging Tab*: Displays the outstanding balance categorized into aging buckets (Current, 30-60, 60-90, and 90+ days).
- **Buttons**:
  - *Make Payment*: Opens a payment creation form for this supplier.
  - *Download Statement*: Downloads a PDF statement of accounts.

### 4.6.3 Add Payment Form Page
- **Purpose**: Record payment allocations for supplier bills.
- **Screen Layout**: Split layout. The left column lists outstanding supplier invoices with checkboxes. The right column displays the payment options form.
- **Fields**:
  - *Supplier Name*: Selected supplier name. *Read-only.*
  - *Approved Amount*: Prefilled value matching the selected invoices total. *Read-only.*
  - *Payment Date*: Value date. *Mandatory.*
  - *Payment Method*: Dropdown select: `Bank`, `Cash`, `Cheque`, `Online`. *Mandatory.*
  - *Bank Account*: Mapped company bank account dropdown. *Mandatory if method is Bank, Cheque, or Online.*
  - *Cheque No*: Instrument number. *Mandatory if method is Cheque.*
  - *UTR / Txn ID*: Bank reference code. *Mandatory if method is Online or Bank.*
  - *Narration*: Text note. *Mandatory.*
  - *Internal Notes*: Optional internal notes.
- **Buttons**:
  - *Submit Payment*: Validates inputs, saves the payment record, and posts the journal entry.
  - *Cancel*: Returns to the Suppliers list page.

### 4.6.4 Supplier Payments History Grid
- **Purpose**: Lists registered payment runs.
- **Grid Columns**:
  - *Voucher Reference*: Ref code link. Clicking it opens the details modal.
  - *Date*: Date payment was logged.
  - *Supplier*: Supplier name.
  - *Bank Name*: Paid from bank account description.
  - *Payment Mode*: Tag indicating mode.
  - *Amount*: Total transaction value.
  - *Status*: Tag indicating status: `PENDING`, `APPROVED`, `BANK_SLIP_CREATED` (Slip Ready), or `PAYMENT_SUCCESS` (Done).
  - *Action Links*:
    - **View details**: Opens detail modal.
    - **Slip PDF**: Downloads bank slip for pending transfers.
    - **Upload Proof**: Opens proof file uploader modal.
    - **Mark Complete**: Confirms payment completion and posts GL.

### 4.6.5 AP Aging Report Page
- **Purpose**: Displays supplier payables organized by overdue categories.
- **Fields & Filters**:
  - *Period select*: Date range select.
  - *Category Filter*: Domestic / International select.
- **Grid Columns**:
  - *Supplier Name*: Registered details.
  - *Outstanding Balance*: Net payable.
  - *Current (< 30 days)*: Balance within terms.
  - *30–60 Days*: Overdue bucket.
  - *60–90 Days*: Overdue bucket.
  - *90+ Days*: Overdue bucket.

---

## 4.7 Accounts Receivable (AR) Module
- **Purpose**: Tracks debtors, receipt collections, invoice allocations, and aging status.
- **Who Uses It**: AR Specialists, Finance Officers.
- **Navigation Path**: `Sidebar > AR Receivables > Debtors` or `Receipts`

### 4.7.1 Debtors List Screen
- **Purpose**: Displays client records, active credit parameters, and outstanding balances.
- **Screen Layout**: Table layout with search, filters, totals summary, and action links.
- **Fields & Filters**:
  - *Search*: Search box for customer names or debtor codes.
  - *Outstanding Filter*: Filter options: `All`, `Overdue`, `Zero Balance`.
- **Totals Strip (Top)**:
  - *Total Credit Limit*: Combined credit limit.
  - *Total Debit*: Combined debit totals.
  - *Total Credit*: Combined credit totals.
  - *Unallocated*: Total receipts not applied to invoices.
  - *Outstanding*: Total outstanding receivables balance due.
- **Grid Columns**:
  - *Debtor Name*: Customer name.
  - *Code*: Mapped customer account code.
  - *Credit Limit*: Approved limit value.
  - *Debit*: Sum of customer invoices.
  - *Credit*: Sum of receipts collected.
  - *Unallocated*: Collected receipts awaiting invoice allocation.
  - *Outstanding*: Net receivables outstanding balance.
  - *Open*: Open invoices count.
  - *Actions*: Menu actions: **View details** or **Generate Receipt**.

### 4.7.2 Customer Detail & Invoices Page
- **Purpose**: Customer detail page showing credit parameters, aging stats, open invoices, and receipt history logs.
- **Screen Layout**: Split tab layout. The top section displays card widgets (Outstanding balance, credit days, category). The main tabs organize information:
  - *Invoices Tab*: Lists customer invoices with outstanding balances, payment terms, and status tags.
  - *Receipts Tab*: Lists collection receipts history records.
  - *Aging Tab*: Summarizes outstanding balance across aging categories.
- **Buttons**:
  - *Receive Payment*: Opens the payment receipt modal form.
  - *Download Statement*: Generates a PDF statement.

### 4.7.3 Receive Payment Modal
- **Purpose**: Record collection receipts and allocate them to outstanding invoices.
- **Screen Layout**: Modal overlay split into two sections: customer payment forms on top, invoice allocation table below.
- **Fields**:
  - *Payment Type*: Select dropdown options: `AGAINST_INVOICE`, `ON_ACCOUNT`, `ADVANCE`. *Mandatory.*
  - *Amount Received*: Numeric collection value. *Mandatory. Must be positive.*
  - *Payment Date*: Value date. *Mandatory. Prefilled with today.*
  - *Payment Mode*: Dropdown mode select (`Cash`, `Bank Transfer`, `Cheque`, `UPI`, `DD`). *Mandatory.*
  - *Bank Account*: Destination company bank account dropdown. *Mandatory if mode is not Cash.*
  - *UTR / Chq No / Ref*: Transaction reference code. *Mandatory for bank modes.*
  - *Cheque Date / DD Date*: Instrument print date. *Mandatory if mode is Cheque or DD.*
  - *Remarks*: Narration notes.
- **Invoice Allocation Grid**: Table showing open customer invoices with checkbox inputs and allocation fields. Checked rows are allocated payment. Total allocations must equal Amount Received for `AGAINST_INVOICE` type.
- **Buttons**:
  - *Save Receipt*: Submits form, records ARReceipt and allocations, and posts GL entry.
  - *Cancel*: Closes modal.

### 4.7.4 Receipts History Screen
- **Purpose**: Lists registered receipt vouchers.
- **Grid Columns**:
  - *Receipt No*: Generated ref code link. Clicking it opens details preview modal.
  - *Date*: Date of collection.
  - *Customer*: Customer name.
  - *Amount*: Total value.
  - *Mode*: Payment mode.
  - *Status*: Tag indicating status (`DRAFT`, `CONFIRMED`, `REVERSED`).
  - *Allocations*: List of invoice numbers receipt is applied against.
  - *Action Links*:
    - **View**: Opens receipt details preview.
    - **Allocate**: Enabled if there is an unallocated receipt balance. Opens invoice mapping modal.
    - **Reverse**: Enabled for confirmed receipts. Prompts confirmation to post a reversing receipt GL entry.

### 4.7.5 AR Aging Report Page
- **Purpose**: Summarizes customer receivables by aging category.
- **Fields & Filters**:
  - *Period selector*: Date range select.
- **Grid Columns**:
  - *Customer Name*: Debtor details.
  - *Outstanding Balance*: Net outstanding balance.
  - *Current (< 30 days)*: Balance within terms.
  - *30–60 Days*: Overdue bucket.
  - *60–90 Days*: Overdue bucket.
  - *90+ Days*: Overdue bucket.

---

## 4.8 Expenses Module
- **Purpose**: Manage employee expense claims synced from HRMS and commercial agent invoices.
- **Who Uses It**: AP Specialists, Finance Managers.
- **Navigation Path**: `Sidebar > Expenses > Agent Invoices` or `STI Invoices`

### 4.8.1 Expense Claims Dashboard Screen
- **Purpose**: Main directory listing employee claims.
- **KPI Indicators**: Total Claims, Total Amount, Pending Amount, and Approved current month value.
- **Buttons**:
  - *Sync from HRMS*: Initiates HRMS sync process to fetch approved employee claims.
  - *New Manual Expense*: Opens manual creation form.
  - *Bulk Approve*: Approves selected claims.
  - *Bulk Reject*: Rejects selected claims.
  - *Bulk Mark Paid*: Marks selected claims as paid and posts GL entries.
- **Grid Columns**:
  - *Claim ID*: HRMS claim code.
  - *Date*: Claim date.
  - *Employee*: Employee name and ID.
  - *Category*: Tag showing category (e.g. Travel).
  - *Amount*: Claim amount and currency.
  - *Status*: Tag indicating status (`Draft`, `Submitted`, `Approved`, `Paid`, `Rejected`, `Cancelled`).
  - *Actions*: Edit, delete, view receipt uploader details.

### 4.8.2 Manual Expense Creation Form
- **Purpose**: Manually register expense claims.
- **Fields**:
  - *Employee ID*: Employee code. *Mandatory.*
  - *Employee Name*: Employee name. *Mandatory.*
  - *Date*: Date expense occurred. *Mandatory.*
  - *Category*: Category select dropdown. *Mandatory.*
  - *Amount*: Amount value. *Mandatory.*
  - *Currency*: Currency select dropdown. *Mandatory.*
  - *Description*: Details context. *Mandatory.*
  - *Receipt Upload*: File uploader. *Mandatory for claims above threshold value.*

### 4.8.3 Agent Invoices & STI Invoices Sync Grids
- **Purpose**: Renders imported commercial agent invoices and Sales Tax Invoices (STIs).
- **Grid Columns**:
  - *Invoice No*: Reference code.
  - *Agent / Partner*: Beneficiary supplier name.
  - *Sync Date*: Import timestamp.
  - *Gross Amount*: Base value.
  - *Tax Amount*: Applicable tax.
  - *Net Amount*: Total payable value.
  - *GL Account Mapping*: Mapped ledger account.
  - *Status*: Tag indicating status: `PENDING` or `POSTED`.
  - *Action*: Select checkboxes and click **Post Transactions** to generate AP vouchers.

---

## 4.9 Financial Reports Module
- **Purpose**: Generates and formats accounting outputs (Trial Balance, P&L, Balance Sheet, Cash Flow).
- **Who Uses It**: Accountants, Finance Managers, Auditors.
- **Navigation Path**: `Sidebar > Reports`

### 4.9.1 Trial Balance Report Screen
- **Purpose**: Displays the Trial Balance report.
- **Screen Layout**: Parameter selector bar at the top, hierarchical tree table output below.
- **Fields & Filters**:
  - *From / To Date*: Selection date range.
  - *Group Filter*: Dropdown options to filter by account classes (e.g. Assets).
  - *Search*: Filter accounts by name or code.
  - *Zero Balances Checkbox*: Toggle inclusion of accounts with zero balance.
  - *Expand All Checkbox*: Toggle automatic account hierarchy expansion.
- **Buttons**:
  - *Refresh*: Re-fetches the database ledger values.
  - *Export Excel*: Downloads Trial Balance report spreadsheet.
  - *Export PDF*: Downloads PDF statement report.
  - *Print*: Opens browser print window.
- **Grid Columns**:
  - *Account*: Account name and code. Collapsible tree hierarchy.
  - *Opening Balance (Dr/Cr)*: Prefilled start period balance.
  - *Period Transactions (Dr/Cr)*: Total debit and credit postings.
  - *Closing Balance (Dr/Cr)*: End period balance.

### 4.9.2 Profit & Loss Report Screen
- **Purpose**: Displays company revenues and expenses.
- **Screen Layout**: Top filter bar. Renders report rows below. Supporting charts are visible in the right panel.
- **P&L Structure Rows**:
  - *REVENUE*: Accounts under Income category.
  - *COST OF GOODS SOLD (COGS)*: Accounts under direct cost category.
  - *GROSS PROFIT*: Revenue minus COGS.
  - *OPERATING EXPENSES*: Accounts under Expense category.
  - *NET PROFIT*: Gross Profit minus Operating Expenses.
- **Comparison options**: Dropdown selection allows comparison with prior periods.

### 4.9.3 Balance Sheet Report Screen
- **Purpose**: Renders the company's financial position.
- **Balance Sheet Structure Rows**:
  - *ASSETS*: Current assets (Bank accounts, Receivables) + Non-Current assets (Property).
  - *LIABILITIES*: Short-term liabilities (Payables) + Long-term liabilities.
  - *EQUITY*: Mapped share capitals + Retained earnings + current year P&L net income.
- **Verification Rule**: Renders Assets total and Liabilities + Equity total. They must be equal.

### 4.9.4 Cash Flow Statement Report Screen
- **Purpose**: Reports cash inflows and outflows.
- **Cash Flow Rows**:
  - *OPERATING ACTIVITIES*: Net profit adjustment, receivables change, payables change.
  - *INVESTING ACTIVITIES*: Capital acquisitions, asset sales.
  - *FINANCING ACTIVITIES*: Loan payments, capital share changes.
  - *NET CHANGE IN CASH*: Total cash flow change value.

---

## 4.10 Foreign Exchange (FX) & Currencies Module
- **Purpose**: Manage daily forex rates, mappings, and revaluation runs.
- **Who Uses It**: Finance Managers, Administrators.
- **Navigation Path**: `Sidebar > Accounting > FX Revaluation` or `Settings > FX Mapping`

### 4.10.1 FX Rates Management & Timeline
- **Purpose**: Renders historical currency rate logs and allows manual rate entries.
- **Timeline Columns**:
  - *Date*: Rate date.
  - *Currency Code*: USD, EUR, etc.
  - *Exchange Rate*: Rate value.
  - *Source*: Live api or manual update tag.
- **Buttons**:
  - *Add Exchange Rate*: Opens the Add Rate modal form.
  - *Daily Bulk Edit*: Opens bulk daily rates edit modal.

### 4.10.2 FX Revaluation Run Form
- **Purpose**: Run currency revaluations on receivables or payables.
- **Fields**:
  - *Module Selection*: Select `AP` (Payables) or `AR` (Receivables). *Mandatory.*
  - *Revaluation Date*: Valuation date. *Mandatory.*
  - *Exchange Rates table*: Grid listing currencies with editable fields to enter current valuation rates. *Mandatory.*
- **Sub-workflow Pages**:
  - *Preview Screen*: Renders calculations (unrealized gain/loss amounts, base amounts) per invoice before posting.
  - *Accounting Preview*: Renders draft GL journal entry lines.
- **Buttons**:
  - *Preview Run*: Calculates and displays values on preview panels.
  - *Execute & Post Revaluation*: Submits form, generates journal voucher, and posts to GL.

### 4.10.3 FX Daily Rates Bulk Edit Modal
- **Purpose**: Bulk update exchange rates on a specific date.
- **Fields**:
  - *Rate Date*: Date for the rates. *Mandatory.*
  - *Currencies Grid*: List of foreign currencies with inputs to enter exchange rates. *Mandatory.*
- **Buttons**:
  - *Save Daily Rates*: Overwrites rate records.
  - *Cancel*: Closes modal.

---

## 4.11 Audit Trail Module
- **Purpose**: View and filter system activity logs.
- **Who Uses It**: Auditors, Finance Managers.
- **Navigation Path**: `Sidebar > System > Audit Trail`

### Screen Layout Description:
Standard filter panel at the top. Timeline grid displays audit log entries. Details are viewable in a pop-up details drawer.

### Grid Columns:
- **Timestamp**: Date and time of activity.
- **User**: User email.
- **Entity Type**: Mapped module (e.g. `PAYMENT`, `RECEIPT`).
- **Action**: Event name (`CREATE`, `UPDATE`, `DELETE`, `POST`).
- **Description**: Summary of fields changed.
- **Details (Eye Button)**: Opens modal comparison window showing JSON diffs of database state.

---

## 4.12 Settings Module
- **Purpose**: System settings panel.
- **Who Uses It**: System Administrators, Finance Managers.
- **Navigation Path**: `Sidebar > System > Settings`

### 4.12.1 General Info tab
- **Purpose**: Configure corporate profile.
- **Fields**: Corporate Name, Address, Tax Registry ID, Base Reporting Currency (INR). *Mandatory.*
- **Buttons**: **Save general settings** updates system profile values.

### 4.12.2 Currencies tab
- **Purpose**: Maintain currency database records.
- **Fields**: Currency Code, Name, Symbol, Active Status checkbox.
- **Buttons**: **Add Currency** adds currency records.

### 4.12.3 Fiscal Periods tab
- **Purpose**: Create and manage fiscal periods.
- **Fields (New Fiscal Year)**: Year (e.g., 2027), Start Month, Start Day, End Month, End Day.
- **Period Actions**:
  - *Lock/Close*: Closes fiscal period, preventing postings.
  - *Reopen*: Reopens locked period.

### 4.12.4 Payment Modes tab
- **Purpose**: Define system payment modes.
- **Fields**: Payment Mode Name, Description, Active status.
- **Buttons**: **Add Payment Mode** adds payment mode records.

### 4.12.5 Company Banks tab
- **Purpose**: Register company bank accounts.
- **Fields**: Bank account name, Bank account number, IBAN/SWIFT code, Default currency dropdown.
- **Buttons**: **Add Bank Account** adds bank account records.

### 4.12.6 Accounting Events tab
- **Purpose**: Map external database actions to accounting events.
- **Fields**: Event Code, Name, Default Debit Account select, Default Credit Account select.
- **Buttons**: **Save Event Mapping** updates posting rules.

### 4.12.7 Payment Mode Ledgers tab
- **Purpose**: Link payment modes to GL accounts.
- **Fields**: Payment Mode, Mapped GL Ledger account select. *Mandatory.*
- **Buttons**: **Save Mapping** updates mapping records.

### 4.12.8 Bank Ledger Mapping tab
- **Purpose**: Link company bank records to active bank asset accounts.
- **Fields**: Company Bank selection, Mapped GL ledger account select. *Mandatory.*
- **Buttons**: **Save Mapping** updates mapping records.

### 4.12.9 FX Mapping tab
- **Purpose**: Define realized and unrealized FX gain and loss ledger accounts.
- **Fields**: Realized Gain Account, Realized Loss Account, Unrealized Gain Account, Unrealized Loss Account. *Mandatory.*
- **Buttons**: **Save FX mapping rules** updates mapping records.

---

# CHAPTER 5: STEP-BY-STEP BUSINESS WORKFLOWS

## 5.1 Create Supplier (Inventory Sync Integration)
- **Workflow Overview**: Create a new supplier profile. Supplier master directories are synced automatically from the read-only Inventory database. To register a supplier in the Accounts system, users must create a COA mapping configuration.
- **Step 1**: Log in as a **Finance Manager** or **Administrator** and navigate to `Sidebar > System > Settings`.
- **Step 2**: Click the **Accounting Events** or **Bank Ledger Mapping** configurations tabs.
- **Step 3**: The system displays a dropdown list of imported supplier keys from the Inventory DB. Select the required supplier name.
- **Step 4**: Choose the default Accounts Payable reconciliation control ledger account (e.g. `2100 - Creditors Control Account`) to link.
- **Step 5**: Click **Save Mapping**. The system executes the DB query and displays: `"Supplier account mapped successfully"`. The supplier is now listed in `Sidebar > Payables > Suppliers`.

## 5.2 Update Supplier Records
- **Workflow Overview**: Modify credit limit days or contact information.
- **Step 1**: Open `Sidebar > Payables > Suppliers`.
- **Step 2**: Click the **Supplier Name** link in the grid to open the supplier detail page.
- **Step 3**: Click the **Edit Details** button in the header toolbar.
- **Step 4**: The fields become editable. Update the **Credit Limit** (e.g., change from `500,000` to `750,000`) or **Credit Days** (e.g. change from `30` to `45`).
- **Step 5**: Click **Save Changes**. The system validates values and displays: `"Supplier updated successfully"`. The details are logged in the audit trail.

## 5.3 Create Payment Request (Draft AP Payment)
- **Workflow Overview**: Initiate an outstanding supplier invoice payment.
- **Step 1**: Navigate to `Sidebar > Payables > Suppliers`. Locate the supplier and click **Make Payment** in the row actions menu.
- **Step 2**: The invoice allocation screen renders, listing open invoices. Check the checkboxes next to the target invoices. The system auto-fills the allocated amount up to the invoice outstanding value.
- **Step 3**: Set the **Payment Method** to `Bank`. Select the funding company bank account in the dropdown list.
- **Step 4**: Set the payment value date in the **Payment Date** field.
- **Step 5**: Click **Save Draft**. The payment request is saved. Status updates to `PENDING` or `PAYMENT_CREATED` on the payments list.

## 5.4 Approve Payment Request
- **Workflow Overview**: Finance Officer reviews and authorizes a payment request.
- **Step 1**: Log in as a **Finance Officer** or **Finance Manager** and navigate to `Sidebar > Payables > Supplier Payments`.
- **Step 2**: Locate the pending request with status `PENDING` or `PAYMENT_CREATED`. Click **View Details**.
- **Step 3**: Review the invoices allocation list and bank details.
- **Step 4**: If correct, click **Approve** in the details toolbar modal.
- **Step 5**: Confirm the dialog box prompt. Status updates to `APPROVED`. An audit trail log is created.

## 5.5 Generate Bank Slip PDF
- **Workflow Overview**: Export a payment slip to fund a bank transfer.
- **Step 1**: Navigate to `Sidebar > Payables > Supplier Payments`.
- **Step 2**: Locate the record with an `APPROVED` status. Click **Download Slip** or **Generate Slip** in the row actions.
- **Step 3**: The NestJS PDF engine generates a formatted bank transfer slip detailing the beneficiary bank IBAN/SWIFT and net transaction value.
- **Step 4**: The browser opens the PDF in a new window. Save the file. Status updates to `BANK_SLIP_CREATED` (Slip Ready).

## 5.6 Upload SWIFT Bank Confirmation File
- **Workflow Overview**: Upload proof of transaction from the bank.
- **Step 1**: Log in as an **AP Specialist** and navigate to `Sidebar > Payables > Supplier Payments`.
- **Step 2**: Locate the record showing `BANK_SLIP_CREATED` status. Click **Upload Proof** on the row.
- **Step 3**: Drag and drop the bank transfer proof file (PDF, JPEG, or PNG, max 5MB) into the upload box.
- **Step 4**: Click **Save File**. The system uploads the proof and logs: `"Payment proof uploaded successfully"`. The action link changes to **Mark Complete**.

## 5.7 Complete Supplier Payment Workflow (Final posting)
- **Workflow Overview**: Confirm the payment has been executed, change status to completed, and post to the GL.
- **Step 1**: Open `Sidebar > Payables > Supplier Payments`.
- **Step 2**: Locate the record showing proof has been uploaded. Click **Mark Complete** in the row actions.
- **Step 3**: Confirm the verification checkbox and click **Confirm Completion**.
- **Step 4**: The system validates that the file is attached, updates the payment status to `PAYMENT_SUCCESS` (Done), locks the invoice against further changes, and generates the balanced journal entries (Dr Supplier, Cr Bank).

## 5.8 Customer Invoicing & Sales Sync
- **Workflow Overview**: Import sales invoices from the Sales DB and post to the AR ledger.
- **Step 1**: Navigate to `Sidebar > Accounting > Posting Center`.
- **Step 2**: Click the **Sales Invoices** tab to view the list of pending customer invoices.
- **Step 3**: Select the checkboxes next to the invoices you wish to post.
- **Step 4**: Click **Post Pending Sales** on the toolbar.
- **Step 5**: The sync modal opens, displaying processing statistics. Once complete, it displays: `"Sync completed successfully: X invoices posted, 0 failed"`. Invoices are now listed in the AR ledger.

## 5.9 Customer Receipt Creation
- **Workflow Overview**: Record payment collections from customers.
- **Step 1**: Navigate to `Sidebar > AR Receivables > Debtors`.
- **Step 2**: Locate the customer on the list and click **Generate Receipt** in the row actions.
- **Step 3**: The Receive Payment modal opens. Set the **Payment Type** to `ON_ACCOUNT` or `AGAINST_INVOICE`.
- **Step 4**: Enter the collection amount in the **Amount Received** field.
- **Step 5**: Select the date and choose the method from the **Payment Mode** dropdown.
- **Step 6**: If you select a bank mode, select the destination bank account from the dropdown. Enter the transaction Reference Number (or check number).
- **Step 7**: Click **Save Receipt** to create the receipt voucher.

## 5.10 Allocate Receipt to Customer Invoices
- **Workflow Overview**: Map collected receipts to open customer invoices.
- **Step 1**: Open `Sidebar > AR Receivables > Receipts`.
- **Step 2**: Locate a receipt showing unallocated balance. Click **Allocate** on the row.
- **Step 3**: The invoice allocation modal loads.
- **Step 4**: Check the checkboxes next to the target invoices. The system auto-fills the allocation amount up to the invoice outstanding value. You can adjust the allocated amount manually.
- **Step 5**: Verify that the **Total Applied** amount equals the **Amount Received**. The **Unallocated Balance** indicator must show `0.00`.
- **Step 6**: Click **Save Allocations**. The system updates the allocation logs and posts the entry (Dr Bank, Cr Debtors Control Ledger).

## 5.11 Create Manual Journal Entry (Draft Voucher)
- **Workflow Overview**: Initiate manual journal adjustments.
- **Step 1**: Navigate to `Sidebar > Accounting > Vouchers`.
- **Step 2**: Click the **New Voucher** dropdown menu in the top right and select **Journal Voucher**.
- **Step 3**: In the entry header form, select the **Voucher Date**. Enter a detailed description in the **Narration** field.
- **Step 4**: In the Voucher lines table, select the first account code from the searchable selector. Set the line type to **Dr** (Debit) and enter the amount.
- **Step 5**: Click **Add Line** at the bottom of the table. Select the offset account code. Set the line type to **Cr** (Credit) and enter the matching amount.
- **Step 6**: Ensure the **Difference** indicator shows `0.00` (green tag).
- **Step 7**: Click **Save Draft** to save the voucher.

## 5.12 Post Transaction Voucher to General Ledger
- **Workflow Overview**: Post a draft voucher to the GL.
- **Step 1**: Navigate to `Sidebar > Accounting > Vouchers`.
- **Step 2**: Locate your draft voucher on the Vouchers list. Click **Post** in the row actions menu.
- **Step 3**: Confirm the dialog box prompt.
- **Step 4**: The system validates that the entries are balanced (debits equal credits), posts the voucher to the General Ledger, freezes the voucher from edits, and logs the action in the audit trail.

## 5.13 Chart of Accounts - Add Postable Account
- **Workflow Overview**: Create a new postable account in the Chart of Accounts hierarchy.
- **Step 1**: Navigate to `Sidebar > Accounting > Chart of Accounts`.
- **Step 2**: Locate the parent group account in the left hierarchy tree. Click **Add Child Account** on the row.
- **Step 3**: The account creation form loads on the right panel.
- **Step 4**: Enter a unique numeric code matching the parent structure in the **Account Code** field. Enter the account name.
- **Step 5**: Choose `Asset`, `Liability`, `Equity`, `Income`, or `Expense` in the **Account Type** dropdown.
- **Step 6**: Select the standard increase side in the **Normal Balance** dropdown.
- **Step 7**: Check the **Allow Posting** checkbox.
- **Step 8**: Click **Save Account**. The new account is saved and displayed in the left tree.

## 5.14 Run Foreign Exchange (FX) Revaluation
- **Workflow Overview**: Calculate and post unrealized exchange rate differences at month-end.
- **Step 1**: Navigate to `Sidebar > Accounting > FX Revaluation`.
- **Step 2**: Select the target ledger: **AP** or **AR**.
- **Step 3**: Set the **Revaluation Date** (usually month-end date).
- **Step 4**: Enter current revaluation rates in the currencies grid.
- **Step 5**: Click **Preview Run** to view calculated estimates.
- **Step 6**: If correct, click **Execute & Post Revaluation**. The revaluation journal voucher is created and posted to the GL.

## 5.15 Reopen and Close Fiscal Periods
- **Workflow Overview**: Manage posting date validity by locking or unlocking fiscal periods.
- **Step 1**: Navigate to `Sidebar > System > Settings` and click the **Fiscal Periods** tab.
- **Step 2**: Locate the target period on the list.
- **Step 3**: To close a period: Click the **Lock/Close** icon on the row. Confirm the warning dialog. The period status updates to "Closed", preventing postings.
- **Step 4**: To reopen a closed period: Click the **Reopen** icon on the row. Confirm the warning dialog. The status updates to "Open", enabling postings.

## 5.16 Sync and Generate Trial Balance Report
- **Workflow Overview**: Renders ledger balances statement report.
- **Step 1**: Navigate to `Sidebar > Reports > Trial Balance`.
- **Step 2**: Select the dates and click **Run**.
- **Step 3**: The Trial Balance hierarchical tree table renders showing opening balances, period transactions, and closing balances.
- **Step 4**: Verify that the Debit and Credit totals match at the bottom.
- **Step 5**: Click **Export Excel** or **Export PDF** to download a copy.

## 5.17 Generate Balance Sheet Statement
- **Workflow Overview**: Renders the company assets, liabilities, and equity report.
- **Step 1**: Navigate to `Sidebar > Reports > Balance Sheet`.
- **Step 2**: Set the **As of Date** and click **Run**.
- **Step 3**: The report output renders showing assets, liabilities, and equity calculations.
- **Step 4**: Verify that Assets equal Liabilities + Equity. Click **Export PDF** to save.

## 5.18 Generate Profit & Loss (P&L) Statement
- **Workflow Overview**: Renders company revenues and expenses report.
- **Step 1**: Navigate to `Sidebar > Reports > Profit & Loss`.
- **Step 2**: Set the date range and click **Run**.
- **Step 3**: The statement renders showing gross profits and net income calculations.
- **Step 4**: Review comparison metrics if selected. Click **Export Excel** to save.

## 5.19 Extract System Audit Report Diffs
- **Workflow Overview**: Review transaction logs history details.
- **Step 1**: Navigate to `Sidebar > System > Audit Trail`.
- **Step 2**: Select filters (e.g. user email, module type) and date range.
- **Step 3**: In the audit log grid, click the **Details** (Eye icon) button on a row.
- **Step 4**: The comparison modal drawer opens showing JSON before/after state differences, highlighting changes. Click **Export log** to download a CSV list copy.

## 5.20 Employee Expense Entry & Sync
- **Workflow Overview**: Sync employee claims from HRMS and post expense vouchers.
- **Step 1**: Navigate to `Sidebar > Expenses > STI Invoices` or `Agent Invoices`.
- **Step 2**: Click **Sync from HRMS** on the toolbar. Synced claims are imported.
- **Step 3**: To add a manual claim: Click **New Manual Expense**. Enter the employee's ID, select the claim date, category, currency, and amount. Upload a file of the receipt and click **Submit**.
- **Step 4**: Select the claims and click **Bulk Approve**, then click **Bulk Mark Paid** to trigger payment processing and post entries to the General Ledger.

---

# CHAPTER 6: FINANCIAL REPORTS INTERPRETATION

## 6.1 Trial Balance Report
The Trial Balance report lists the closing balances of all ledger accounts on a specific date. It is used to verify that total debits equal total credits.

### Interpretation Guide:
- **Balanced Check**: The total of the Debit columns must match the total of the Credit columns at the bottom. If they do not match, the system displays a warning.
- **Zero Balances**: Toggle the "Zero Balances" filter checkbox to hide inactive accounts, keeping the view clean.
- **Drill-Down**: Click on any account name to drill down directly to the account's General Ledger detail view to review individual transaction lines.

---

## 6.2 Profit & Loss (P&L) Statement
The Profit & Loss statement summarizes revenues, costs, and expenses incurred during a specific period. It measures a company's financial performance.

### Interpretation Guide:
- **Revenue**: Represents sales synced from the Sales database.
- **Cost of Goods Sold (COGS)**: Represents inventory costs.
- **Operating Expenses**: Highlights employee expenses, bank fees, and realized/unrealized foreign exchange losses.
- **Net Profit**: Calculated as Revenue minus all costs and expenses.

---

## 6.3 Balance Sheet
The Balance Sheet provides a snapshot of the company's financial position at a specific point in time, showing assets, liabilities, and equity.

### Interpretation Guide:
- **Assets**: Structured into current (cash, debtors) and non-current (property, equipment) assets.
- **Liabilities**: Includes accounts payable, short-term liabilities, and long-term debt.
- **Equity**: Capital plus retained earnings.
- **Accounting Equation**: The report enforces the standard accounting equation: `Assets = Liabilities + Equity`.

---

# CHAPTER 7: ERROR RESOLUTION & FAQS

## 7.1 Common Error Messages & Troubleshooting

### Error: "Trial Balance Out of Balance"
- **Reason**: Handled at the database entry level. The transaction journal entry you are trying to post is unbalanced (debits do not equal credits).
- **Resolution**: Check the voucher lines in the draft. Verify that the sum of debit lines equals the sum of credit lines down to the decimal.

### Error: "Posting Date Out of Open Fiscal Period"
- **Reason**: You are trying to save or post a transaction with a date that falls inside a closed or locked fiscal period.
- **Resolution**: Adjust the transaction date to fall within the active open fiscal period, or request an administrator to temporarily reopen the period.

### Error: "Missing Exchange Rate on Transaction Date"
- **Reason**: The system is processing a foreign currency invoice or payment, but there is no entry in the exchange rate table for that date.
- **Resolution**: Navigate to the FX module, click **Add Rate**, and enter the exchange rate for the transaction currency on the specific date.

---

## 7.2 Frequently Asked Questions (FAQs)

#### Q: Can I edit a voucher after it has been posted?
**A**: No. Once a voucher is posted, it is locked to maintain the integrity of the audit trail. To correct an error on a posted voucher, you must create a reversing voucher entry.

#### Q: How do I change the active fiscal period?
**A**: Select your preferred open period from the dropdown selector located in the main header bar. The active page data and reporting scopes will update immediately.

#### Q: What file formats are supported for uploading proof of payment?
**A**: The system supports PDF, JPEG, and PNG formats. The maximum file size per upload is 5MB.

---

# CHAPTER 8: BEST PRACTICES & GLOSSARY

## 8.1 Best Practices
- **Daily Reconciliations**: Reconcile AR receipts and AP payments daily to keep cash position metrics accurate.
- **Detailed Narrations**: Always enter descriptive narrations on vouchers and lines to ensure audit trail clarity.
- **Period-End Locks**: Close fiscal periods promptly at month-end to prevent backdated adjustments.
- **Secure Sessions**: Always manually log out when leaving your workstation.

## 8.2 Glossary of Terms
- **Contra Entry**: A transaction involving cash and bank accounts only (e.g. cash withdrawals or bank transfers).
- **Debtors Control Account**: A summary account in the General Ledger representing the total amount outstanding from customers.
- **Retained Earnings**: Cumulative net earnings of the company that are retained rather than distributed.
- **Unrealized Gain/Loss**: Theoretical profits or losses from foreign currency holdings based on exchange rate fluctuations, realized only upon transaction settlement.

---

# CHAPTER 9: APPENDICES

## 9.1 Keyboard Shortcuts
- `Ctrl + S`: Save Voucher / Form
- `Esc`: Close Modal / Cancel Form
- `Tab`: Navigate between form input fields
- `Enter`: Move focus to the next field in grids

## 9.2 Status Code Definitions
- **DRAFT**: Voucher is created but not posted to the GL. It can be edited or deleted.
- **PENDING**: Payment/Receipt request is created and awaiting verification or authorization.
- **APPROVED**: Transaction is authorized and ready for execution or posting.
- **COMPLETED**: Payment executed, proof uploaded, and GL entries posted.
- **CLOSED**: Fiscal period is locked. No new postings are allowed.
