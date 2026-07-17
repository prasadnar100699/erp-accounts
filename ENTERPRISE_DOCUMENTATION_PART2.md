# ALCHEM ACCOUNTS API - ENTERPRISE DOCUMENTATION (PART 2)

**Continuation of 18 Professional Enterprise Documents**

---

# DOCUMENT 3: FUNCTIONAL REQUIREMENT DOCUMENT (FRD)

## 3.1 Screen-Wise Requirements

### 3.1.1 Login Screen

**Screen Name**: Authentication - User Login  
**Location**: `/login`  
**Access**: Public (no authentication required)  
**Components**:
- Email input field (required)
- Password input field (required, masked)
- "Remember me" checkbox
- "Login" button
- "Forgot Password" link (placeholder)
- Error message display

**Validation Rules**:
- Email: Valid email format
- Password: Not empty, minimum 6 characters
- Both fields required before submission

**Success Path**:
1. User enters email and password
2. System calls POST `/auth/signin`
3. System receives JWT token
4. System stores token in localStorage
5. System redirects to `/dashboard`
6. User sees "Login successful" toast

**Error Path**:
1. Invalid credentials: Show "Invalid email or password"
2. User not found: Show "User not found"
3. Network error: Show "Unable to connect to server"

**Source**: [AuthController](src/modules/auth/controllers/auth.controller.ts), [Login.tsx](src/components/Login.tsx)

### 3.1.2 Dashboard Screen

**Screen Name**: Home - Dashboard  
**Location**: `/dashboard`  
**Access**: Authenticated users  
**Components**:
- Key metrics cards:
  - GL Summary: Total Debits, Total Credits, Balance
  - AP Summary: Payable, Pending, Paid this month
  - AR Summary: Receivable, Pending, Collected this month
  - Cash Position: Current, 7-day trend
- Quick actions:
  - New AP Payment
  - New AR Receipt
  - New Journal Entry
- Recent transactions (10 latest)
- Fiscal period selector
- Period-to-date charts

**Data Source**: Multiple services aggregate GL, AP, AR data

**Refresh Rate**: 5 minutes (auto-refresh)

**Export**: Dashboard can be printed

### 3.1.3 Accounts Payable - Suppliers Screen

**Screen Name**: AP Module - Suppliers List  
**Location**: `/ap/suppliers`  
**Access**: AP Module users  
**Components**:
- Supplier search box (search by name, ID)
- Supplier list table:
  - Columns: Supplier ID, Name, Contact, Currency, Outstanding, Open Bills, Last Activity, Category
  - Sorting: All columns sortable
  - Pagination: 50 rows per page
  - Row actions: View Details, Make Payment
- Filters: Active/Inactive, Domestic/International, Payment Status
- Add Supplier button (placeholder)

**Data Binding**:
```typescript
GET /ap/suppliers
Response: SupplierResponse[] {
  id: string
  name: string
  contact: string
  currency: string
  outstanding: number
  open_bills: number
  last_activity: string | null
  supplier_category: 'Domestic' | 'International'
}
```

**Source**: [SupplierDetail.tsx](src/features/ap/Suppliers.tsx), [ApService.getSuppliers()](src/modules/accounting/ap/services/ap.service.ts)

### 3.1.4 AP - Supplier Details & Invoices Screen

**Screen Name**: AP Module - Supplier Details  
**Location**: `/ap/suppliers/:supplier_id`  
**Access**: AP Module users  
**Components**:
- Supplier header:
  - Name, Code, Category, Credit Limit, Credit Days
  - Contact details, Address, Tax Number
  - Outstanding balance (real-time)
- Invoices table:
  - Invoice Number, Date, Amount, Tax, Status, Payment Status
  - Actions: Pay, Adjust (debit/credit note)
- Aging table:
  - Current (< 30 days), 30-60, 60-90, 90+ days
  - Amount per bucket
  - % of total

**Calculations**:
```
Outstanding = Σ(Invoice Amount) - Σ(Paid Amount)
Aging 30 days = Invoices where (Today - Invoice Date) > 30
```

**Source**: [SupplierDetail.tsx](src/features/ap/SupplierDetail.tsx), [ApService.getSupplierDetail()](src/modules/accounting/ap/services/ap.service.ts)

### 3.1.5 AP - Supplier Payments Screen

**Screen Name**: AP Module - Supplier Payments  
**Location**: `/ap/supplier-payments`  
**Access**: Finance users  
**Components**:
- Payment search (by supplier, payment ID, status)
- Payment list table:
  - Ref, Date, Supplier, Bank, Mode, Amount, Currency, Status
  - Has Slip (Y/N), Slip URL (if exists)
  - Row actions: View, Download Slip, Upload Proof, Mark Complete
- Filters: Status (Pending, Approved, Completed), Date range, Fiscal period

**API Binding**:
```typescript
GET /ap/supplier-payments?fiscal_period_id=123
Response: SupplierPaymentResponse[] {
  id: number
  ref: string
  date: string | null
  supplier_name: string
  bank_name: string
  payment_mode: string
  amount: number
  currency: string
  hasSlip: boolean
  slipUrl: string | null
  invoices_count: number
  status: string
  payment_status: string | null
  slip_path: boolean
}
```

**Source**: [SupplierPayments.tsx](src/features/ap/SupplierPayments.tsx)

### 3.1.6 AP - Add/Edit Payment Screen

**Screen Name**: AP Module - Add Payment  
**Location**: `/ap/payments/add` (or `/ap/payments/:id/edit`)  
**Access**: AP users  
**Components**:
- Supplier search/select (dropdown)
- Invoice list (filtered by supplier):
  - Checkboxes to select invoices
  - Amounts auto-calculated (Σ Selected)
- Payment details form:
  - Total amount (auto, read-only)
  - Payment mode (dropdown): Cash, Cheque, Bank Transfer, DD
  - Bank selection (conditional, if mode != Cash)
  - Payment date
  - Reference number
  - Narration
- Generate slip button
- Save button

**Form Validation**:
- Supplier: Required
- At least 1 invoice selected
- Payment amount = selected invoices total
- Payment date: <= today
- Bank: Required if mode != Cash

**Workflow**:
```
1. Select supplier
2. Select invoices (totals update)
3. Enter payment details
4. System generates bank slip (PDF)
5. User downloads slip
6. User initiates bank transfer
7. User uploads proof file
8. System marks payment "Complete"
9. GL posted automatically
```

**Source**: [AddPayment.tsx](src/features/ap/AddPayment.tsx), [AddPaymentModal.tsx](src/features/ap/AddPaymentModal.tsx)

### 3.1.7 Accounts Receivable - Customers Screen

**Screen Name**: AR Module - Customers List  
**Location**: `/ar/customers`  
**Access**: AR Module users  
**Components**:
- Customer search box
- Customer list table:
  - Customer ID, Name, Category, Currency, Outstanding, Last Receipt
  - Sorting, Pagination, Filters
- Quick actions: View Details, Receive Payment

**API Binding**:
```typescript
GET /ar/customers?limit=50&offset=0
Response: {
  data: Customer[]
  total: number
  limit: number
  offset: number
}
```

**Source**: [ARClientsPage.tsx](src/features/ar/ARClientsPage.tsx)

### 3.1.8 AR - Customer Details & Receipts Screen

**Screen Name**: AR Module - Customer Details  
**Location**: `/ar/customers/:customer_id`  
**Access**: AR Module users  
**Components**:
- Customer header: Name, ID, Category, Credit Limit, Credit Terms
- Outstanding balance (real-time)
- Invoice list (overdue, current, future):
  - Invoice #, Date, Amount, Paid, Outstanding
- Receipt history (last 10):
  - Date, Amount, Mode, Status, Allocated To
- Aging summary
- Actions: Receive Payment, Issue Credit Note, Adjust Balance

**Calculations**:
```
Outstanding = Σ(Invoice Amount) - Σ(Allocated Receipts)
Overdue = Invoices where (Today - Invoice Date) > Terms
Days Sales Outstanding = Σ(Outstanding) / (Monthly Sales / 30)
```

**Source**: [ARCustomerDetails.tsx](src/features/ar/ARCustomerDetails.tsx)

### 3.1.9 AR - Receipts List Screen

**Screen Name**: AR Module - Receipts  
**Location**: `/ar/receipts`  
**Access**: AR Module users  
**Components**:
- Receipt search (by customer, receipt #, date range)
- Receipt list table:
  - Receipt #, Date, Customer, Amount, Mode, Status, Allocations
  - Pagination, sorting, filters
  - Row actions: View, Edit, Allocate, Reverse
- Filters: Status, Mode, Date range, Fiscal period

**API Binding**:
```typescript
GET /ar/receipts?limit=50&offset=0
Response: {
  data: ARReceipt[]
  total: number
}
```

**Source**: [Receipts.tsx](src/features/ar/Receipts.tsx)

### 3.1.10 AR - Receive Payment Modal

**Screen Name**: AR Module - Receive Payment (Modal)  
**Location**: Opens as modal on customer details page  
**Access**: AR users  
**Components**:
- Customer (read-only, pre-selected)
- Receipt date
- Receipt amount
- Receipt mode (dropdown): Cash, Bank Transfer, Cheque, UPI, DD
- Bank details (conditional, if mode != Cash)
  - Bank account selector
  - Bank reference
- Invoice allocation table:
  - Checkboxes to select invoices
  - Allocated amount per invoice
  - Total allocation (must = receipt amount)
- Preview button (shows summary)
- Save button

**Validation**:
- Receipt date: <= today
- Receipt amount: > 0, decimal(15,2)
- Bank fields: Required if mode != Cash
- Allocations: Total = Receipt Amount

**Workflow**:
```
1. Enter receipt date and amount
2. Select receipt mode
3. If bank mode: Select bank account
4. Select invoices to allocate:
   - Overdue invoices highlighted
   - Max allocation pre-filled
5. Adjust allocations manually if needed
6. Preview shows summary
7. Save creates:
   - ARReceipt record
   - ARReceiptAllocation records (1 per invoice)
   - GL posting (Debit Bank, Credit AR)
   - Updates customer balance
```

**Source**: [ReceivePaymentModalFinal.tsx](src/features/ar/ReceivePaymentModalFinal.tsx)

### 3.1.11 General Ledger - GL Screen

**Screen Name**: General Ledger Module - GL Entries  
**Location**: `/gl/entries`  
**Access**: Accounting users  
**Components**:
- GL account search/filter
- GL account list (hierarchical):
  - Account Code, Name, Type, Debit, Credit, Balance
  - Parent-child hierarchy (expandable)
- Filters: Account Type, Fiscal Period, Date Range
- Actions: View Transactions, Drill Down

**Calculations**:
```
Balance (by account) = Opening + Σ(Debits) - Σ(Credits)
Trial Balance = Σ(All Debits) vs Σ(All Credits) [Must equal]
```

**Source**: [GeneralLedger.tsx](src/features/general-ledger/GeneralLedger.tsx)

### 3.1.12 Voucher - New Journal Entry Screen

**Screen Name**: Voucher Module - New Journal Entry  
**Location**: `/vouchers/journal/new`  
**Access**: Accountants  
**Components**:
- Entry header:
  - Voucher type (read-only): Manual Journal
  - Entry date
  - Narration/Description
  - Fiscal period (auto-selected, editable)
- Journal lines table:
  - Account code (searchable dropdown)
  - Account name (read-only, auto-filled)
  - Debit amount
  - Credit amount
  - Reference (optional)
- Add line / Remove line buttons
- Total row (shows Σ Debits, Σ Credits, Difference)
- Validation: Difference must be 0
- Save & Post button

**Form Validation**:
- Entry date: Within fiscal period, <= today
- Minimum 2 lines (1 debit, 1 credit)
- Debit total = Credit total (within rounding)
- Account must exist and allow posting
- Amount: Decimal(15,2), positive

**Workflow**:
```
1. Enter entry date and narration
2. Add lines:
   - Line 1: Account A (Debit 1,000)
   - Line 2: Account B (Credit 1,000)
   - Difference shown: 0
3. Validate all fields
4. Save creates JournalEntry + JournalLine records
5. Post posts GL entries
   - Creates GeneralLedgerEntry for each line
   - Updates GL balances
   - Creates audit log entries
```

**Source**: [NewJournalVoucher.tsx](src/features/general-ledger/vouchers/NewJournalVoucher.tsx)

### 3.1.13 Reports - Trial Balance Screen

**Screen Name**: Reports - Trial Balance  
**Location**: `/reports/trial-balance`  
**Access**: All users  
**Components**:
- Report parameters:
  - Fiscal period (dropdown)
  - As of date (calendar picker)
  - GL account range (text filters)
- Report execution:
  - Run button
  - Loading indicator
- Report output:
  - Account Code, Name, Type
  - Opening Balance, Debits, Credits, Closing Balance
  - Total row: Σ Debits = Σ Credits (validation)
- Export: PDF, Excel
- Refresh interval: Auto-refresh every 5 minutes

**Calculations**:
```
Opening Balance = Closing balance from prior period
Debits = Σ(Debit GL entries) for period
Credits = Σ(Credit GL entries) for period
Closing = Opening + Debits - Credits
```

**Validation Check**:
```
If Σ(Debits) != Σ(Credits) in Closing Balance:
  Display warning: "Trial Balance out of balance"
```

**Source**: [TrialBalance.tsx](src/features/reports/TrialBalance.tsx)

### 3.1.14 Reports - Balance Sheet Screen

**Screen Name**: Reports - Balance Sheet  
**Location**: `/reports/balance-sheet`  
**Access**: All users  
**Components**:
- Report parameters: As of date, Fiscal period
- Report structure:
  - ASSETS (Current + Non-Current)
    - Sum of all GL accounts with type = Asset
  - LIABILITIES (Current + Non-Current)
    - Sum of all GL accounts with type = Liability
  - EQUITY
    - Opening Equity + Retained Earnings + Current Year P&L
- Totals: Assets = Liabilities + Equity
- Export options: PDF, Excel

**Source**: [BalanceSheet.tsx](src/features/reports/BalanceSheet.tsx)

### 3.1.15 Reports - Profit & Loss Screen

**Screen Name**: Reports - Profit & Loss Statement  
**Location**: `/reports/profit-loss`  
**Access**: All users  
**Components**:
- Report period: Date range or fiscal period
- Statement structure:
  - REVENUE
  - COST OF GOODS SOLD
  - GROSS PROFIT (Revenue - COGS)
  - OPERATING EXPENSES
  - EBITDA
  - D&A
  - EBIT
  - OTHER INCOME/EXPENSE
  - EBT
  - TAXES
  - NET PROFIT
- Comparison: Current Period vs Prior Period (% change)
- Charts: Revenue trend, Expense breakdown
- Export: PDF, Excel

**Source**: [ProfitAndLoss.tsx](src/features/reports/ProfitAndLoss.tsx)

### 3.1.16 Settings - Chart of Accounts Screen

**Screen Name**: Settings - Chart of Accounts  
**Location**: `/settings/coa`  
**Access**: Finance Managers  
**Components**:
- COA search/filter
- COA tree (hierarchical):
  - Parent accounts (collapsible)
  - Child accounts
  - Actions: Edit, Delete, Add Child
- Add new account form:
  - Code (unique, max 50 chars)
  - Name (required, max 255 chars)
  - Description (optional, max 500 chars)
  - Account Type (dropdown): Asset, Liability, Equity, Revenue, Expense, etc.
  - Normal Balance: Debit or Credit
  - Allow Posting: Checkbox (yes/no)
  - Parent Account (for hierarchical structure)
  - Currency (future field)
- Save / Cancel buttons

**Validation**:
- Code must be unique
- Account Type required
- Normal Balance required
- If Allow Posting = false, account acts as header/parent only

**Source**: [ChartOfAccounts.tsx](src/features/chart-of-accounts/ChartOfAccounts.tsx)

### 3.1.17 Audit Trail Screen

**Screen Name**: Audit Module - Audit Trail  
**Location**: `/audit/trail`  
**Access**: Auditors, Finance Managers  
**Components**:
- Filter criteria:
  - Transaction type (GL, AP, AR, COA, etc.)
  - Date range
  - User (dropdown)
  - Entity type (Invoice, Payment, Receipt, etc.)
  - Action (Create, Update, Delete, Post)
- Audit log table:
  - Timestamp, User, Entity Type, Action, Before, After
  - Pagination (100 rows per page)
  - Sorting: Timestamp (descending by default)
- Export: CSV, Excel

**Data Source**:
```typescript
GET /audit/logs?type=PAYMENT&startDate=&endDate=&user=
Response: AuditLog[] {
  id: number
  timestamp: Date
  userId: number
  userName: string
  entityType: string
  entityId: number
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'POST'
  beforeValue: object
  afterValue: object
  changes: string
}
```

**Source**: [AuditTrail.tsx](src/features/audit/AuditTrail.tsx)

## 3.2 Module-Wise Functional Requirements

### 3.2.1 AP Module Functions

| Function | Input | Processing | Output | Status |
|----------|-------|-----------|--------|--------|
| Get Suppliers | - | Query Inventory DB for active suppliers | List of suppliers | ✅ Implemented |
| Get Supplier Detail | Supplier ID | Fetch supplier + outstanding invoices | Supplier detail + invoice list | ✅ Implemented |
| Get Supplier Payments | Fiscal Period (opt) | Query payments by supplier + period | List of payments with status | ✅ Implemented |
| Create Payment | Invoice IDs + amount + bank | Validate, create ApPayment record | Payment ID, bank slip path | ✅ Implemented |
| Generate Bank Slip | Payment ID | Create PDF slip using template | PDF file path | ✅ Implemented |
| Regenerate Bank Slip | Payment ID | Delete + regenerate PDF | New PDF path | ✅ Implemented |
| Get Bank Slip Info | Payment ID | Query ApPayment + file path | Slip metadata | ✅ Implemented |
| Download Bank Slip | Payment ID | Read PDF from storage | PDF file (download) | ✅ Implemented |
| Upload Payment Proof | Payment ID + File | Save file to storage/payment-proofs | File path | ✅ Implemented |
| Complete Payment | Payment ID + Proof | Post GL + update payment status | GL posting status | ✅ Implemented |
| Get Supplier Aging | Supplier ID | Calculate aging buckets (30/60/90+) | Aging summary | Partial |

### 3.2.2 AR Module Functions

| Function | Input | Processing | Output | Status |
|----------|-------|-----------|--------|--------|
| Get Customers | Query params | Query Sales DB for customers | Paginated customer list | ✅ Implemented |
| Get Customer Detail | Customer ID | Fetch customer + invoices + receipts | Customer detail + history | ✅ Implemented |
| Create Receipt | Receipt DTO | Validate + create ARReceipt + allocations | Receipt ID + GL posting status | ✅ Implemented |
| Allocate Receipt | Receipt ID + Allocations | Create ARReceiptAllocation records | Allocation IDs + summary | ✅ Implemented |
| Confirm Receipt | Receipt ID | Update status to CONFIRMED + post GL | GL posting status | ✅ Implemented |
| Get Receipts | Query params | Query AR_receipts + allocations | Paginated receipt list | ✅ Implemented |
| Reverse Receipt | Receipt ID + Reason | Create reversal entry + post GL | Reversal GL posting | Partial |
| Get Customer Aging | Customer ID | Calculate aging buckets | Aging summary | ✅ Implemented |
| Get Trial Balance | Period | Sum GL by account | Trial Balance report | ✅ Implemented |

### 3.2.3 GL Module Functions

| Function | Input | Processing | Output | Status |
|----------|-------|-----------|--------|--------|
| Post Event | Event Code + Context | Validate event, build journal, post GL | Journal ID + GL posting details | ✅ Implemented |
| Post Custom Event | Event Code + Lines | Custom GL lines + validation | Journal ID | ✅ Implemented |
| Get GL Entries | Account ID + Period | Query GeneralLedgerEntry records | GL entry list | ✅ Implemented |
| Reverse Entry | Journal ID + Reason | Create reversing journal + post GL | Reversal journal ID | Partial |
| Get Trial Balance | Period | Sum GL accounts for period | Trial Balance | ✅ Implemented |
| Post Journal | Journal ID | Post journal lines to GL | GL posting status | ✅ Implemented |

### 3.2.4 Reports Module Functions

| Function | Input | Processing | Output | Status |
|----------|-------|-----------|--------|--------|
| Trial Balance | Period + Options | Aggregate GL by account | Trial balance report (JSON/CSV) | ✅ Implemented |
| Balance Sheet | As of Date | Format GL data per accounting structure | Balance sheet report | ✅ Implemented |
| Profit & Loss | Period | Calculate revenue - expenses | P&L report | ✅ Implemented |
| Cash Flow | Period | Calculate cash inflows/outflows | Cash flow report | ✅ Implemented |
| Aging Report (AP) | Supplier ID + Period | Calculate aging buckets | AP aging summary | ✅ Implemented |
| Aging Report (AR) | Customer ID + Period | Calculate aging buckets | AR aging summary | ✅ Implemented |
| GL Detail | Account + Period | Get detailed transactions | GL transaction list | ✅ Implemented |

## 3.3 Feature-Wise Requirements

### 3.3.1 Multi-Database Support

**Feature**: Read from multiple databases with proper scoping

**Requirements**:
- Suppliers read from Inventory DB only
- Customers read from Sales DB only
- Users read from Users DB only
- GL data (accounts DB) is authoritative
- No cross-database writes (read-only for external DBs)
- Sync mechanism for data consistency

**Implementation**: [Multiple TypeOrmModule.forRoot() configurations](src/app.module.ts)

**Testing**: Verify each module uses correct DataSource

### 3.3.2 GL Posting Engine

**Feature**: Automatic GL posting for business events

**Requirements**:
- Supports 8+ event types (PURCHASE_INVOICE, SUPPLIER_PAYMENT, etc.)
- Double-entry validation (debit = credit)
- Idempotent posting (no duplicates)
- Transaction support (atomic posting)
- Audit logging (who, what, when)
- FX support (multi-currency GL entries)

**Implementation**: [PostingEngineService](src/modules/accounting/posting/services/posting-engine.service.ts)

**Events Defined**:
- PURCHASE_INVOICE
- SUPPLIER_PAYMENT
- SALES_INVOICE
- CUSTOMER_PAYMENT
- BANK_RECEIPT
- CASH_RECEIPT
- FX_REVALUATION
- MANUAL_JOURNAL
- CREDIT_NOTE
- DEBIT_NOTE
- CONTRA_ENTRY

### 3.3.3 Bank Slip Generation

**Feature**: Generate PDF bank slips for payments

**Requirements**:
- Use company bank slip template
- Include: Supplier, amount, bank details, cheque number (if applicable)
- Generated slips stored in storage/agent-bank-slips
- Downloadable via API
- Regeneratable if needed
- Tracked in ApPayment.slip_path

**Implementation**: [BankSlipGeneratorService](src/modules/accounting/bank-slip/services/bank-slip-generator.service.ts)

**Templates**: One per company bank account

**Format**: PDF via PDFKit

### 3.3.4 Receipt Allocation

**Feature**: Allocate customer receipts to invoices

**Requirements**:
- Support multiple allocations per receipt
- Validate allocation total = receipt amount
- Support partial invoice payments
- Track on-account balances
- Update GL automatically
- Support advance receipts

**Implementation**: [ReceiptAllocationService](src/modules/accounting/ar/services/receipt-allocation.service.ts)

**Validation**: ReceiptAllocationService.validate()

### 3.3.5 FX Revaluation

**Feature**: Handle multi-currency GL balances

**Requirements**:
- Track exchange rates at transaction date
- Support period-end FX revaluation
- Generate FX gain/loss GL entries
- Calculate realized vs unrealized gains
- Support multiple base currencies (planned)

**Implementation**: [FxRevaluationService](src/modules/accounting/fx/services/fx-revaluation.service.ts)

**Entries Created**:
- Debit: FX Gain/Loss GL Account
- Credit: Currency Revaluation Account

### 3.3.6 Fiscal Period Management

**Feature**: Organize transactions into accounting periods

**Requirements**:
- Support 12+ periods per year
- Open/Close workflow with date ranges
- Lock closed periods from posting
- Support multi-year periods
- Validate transactions within period dates

**Implementation**: [FiscalPeriodService](src/modules/accounting/fiscal-period/services/fiscal-period.service.ts)

**State Machine**:
- OPEN → Can post transactions
- CLOSED → No posting, read-only

### 3.3.7 Audit Trail

**Feature**: Complete transaction audit logging

**Requirements**:
- Log all GL postings (journal + lines created)
- Log all AP/AR transactions
- Track user, timestamp, action
- Store before/after values for updates
- 7-year retention
- Export capability

**Implementation**: [AuditLogService](src/modules/accounting/audit/services/audit-log.service.ts)

**Audited Entities**:
- GeneralLedgerEntry
- JournalEntry, JournalLine
- ApPayment, ApNotes
- ARReceipt, ARReceiptAllocation
- All master data changes

### 3.3.8 Payment Proof Upload

**Feature**: Store payment supporting documents

**Requirements**:
- Support file types: PDF, JPG, PNG
- Max file size: 10 MB
- Store in storage/payment-proofs
- File path tracked in ApPayment.proof_file_path
- Secure access (authenticated users only)
- Versioning (multiple proofs per payment)

**Implementation**: [ApController.uploadProof()](src/modules/accounting/ap/controllers/ap.controller.ts)

**Storage**: Disk storage in project root

## 3.4 CRUD Operations

### 3.4.1 Chart of Accounts CRUD

**Create COA Account**:
```
POST /coa
Body: {
  code: "1001",
  name: "Cash at Bank",
  description: "Operating account",
  account_type: "Asset",
  normal_balance: "Debit",
  allow_posting: true,
  parent_id: null
}
Response: CoaEntity { id: 1, ...}
```

**Read COA Accounts**:
```
GET /coa
Query: ?type=Asset&active=true
Response: CoaEntity[]
```

**Update COA Account**:
```
PATCH /coa/1
Body: { name: "Bank Account - Updated", ... }
Response: CoaEntity (updated)
```

**Delete COA Account**:
```
DELETE /coa/1
Response: { success: true }
Validation: Cannot delete if GL entries exist
```

### 3.4.2 AP Payment CRUD

**Create AP Payment**:
```
POST /ap/payments
Body: {
  supplier_id: 123,
  invoice_ids: [456, 457],
  payment_mode: "BANK_TRANSFER",
  bank_id: 789,
  payment_date: "2024-03-15",
  amount: 5000.00
}
Response: {
  id: 999,
  slip_path: "storage/agent-bank-slips/slip_999.pdf",
  status: "SLIP_GENERATED"
}
```

**Read AP Payments**:
```
GET /ap/supplier-payments
Query: ?supplier_id=123&fiscal_period_id=456
Response: SupplierPaymentResponse[]
```

**Update AP Payment**:
```
PATCH /ap/payments/999
Body: { status: "APPROVED" }
Response: ApPayment (updated)
```

**Delete AP Payment**:
```
DELETE /ap/payments/999
Response: { success: true }
Validation: Only if status != COMPLETED
```

### 3.4.3 AR Receipt CRUD

**Create AR Receipt**:
```
POST /ar/receipts
Body: {
  client_id: 123,
  receipt_date: "2024-03-15",
  receipt_amount: 10000,
  receipt_mode: "BANK_TRANSFER",
  bank_id: 456,
  bank_reference: "TXN12345"
}
Response: {
  receipt_id: 789,
  receipt_no: "REC-0001234",
  status: "RECEIPT_CREATED"
}
```

**Read AR Receipts**:
```
GET /ar/receipts
Query: ?client_id=123&limit=50&offset=0
Response: { data: ARReceipt[], total: 100 }
```

**Update AR Receipt** (allocate):
```
PATCH /ar/receipts/789/allocate
Body: {
  allocations: [
    { invoice_id: 456, allocated_amount: 5000 },
    { invoice_id: 457, allocated_amount: 5000 }
  ]
}
Response: ARReceipt (status: RECEIPT_CONFIRMED)
```

**Delete AR Receipt**:
```
DELETE /ar/receipts/789
Response: { success: true }
Validation: Only if status = RECEIPT_CREATED
```

## 3.5 Reporting Features

### 3.5.1 Trial Balance Report

**Purpose**: Verify GL is in balance

**Parameters**:
- Fiscal Period: Required
- As of Date: Required
- GL Account Range: Optional (filter by code pattern)

**Columns**:
- Account Code
- Account Name
- Account Type
- Opening Balance
- Debits (period total)
- Credits (period total)
- Closing Balance (Opening + Dr - Cr)

**Validation**:
- Total Debits must = Total Credits (to .01 precision)
- If not balanced: Show warning

**Source**: [TrialBalanceService](src/modules/accounting/reports/services/trial-balance.service.ts)

### 3.5.2 Balance Sheet Report

**Purpose**: Show financial position

**Structure**:
```
ASSETS
  Current Assets
    - Cash
    - Accounts Receivable
    - Inventory
  Non-Current Assets
    - Fixed Assets
    - Intangibles
    Total Assets: XXX

LIABILITIES
  Current Liabilities
    - Accounts Payable
    - Short-term Debt
  Long-term Liabilities
    - Long-term Debt
    Total Liabilities: XXX

EQUITY
  - Capital
  - Retained Earnings
  - Current Year Profit
  Total Equity: XXX

Total Liabilities + Equity: XXX (should = Assets)
```

**Accounting Equation Check**: Assets = Liabilities + Equity

**Source**: [BalanceSheetService](src/modules/accounting/reports/services/balance-sheet.service.ts)

### 3.5.3 Profit & Loss Report

**Purpose**: Show operating results

**Structure**:
```
REVENUE
  - Sales
  - Service Income
  - Other Income
  Total Revenue: XXX

COST OF GOODS SOLD
  - Beginning Inventory
  + Purchases
  - Ending Inventory
  Total COGS: XXX

GROSS PROFIT (Revenue - COGS): XXX

OPERATING EXPENSES
  - Salaries
  - Rent
  - Utilities
  - Depreciation
  Total OpEx: XXX

EBITDA (Gross Profit - OpEx): XXX

EXTRAORDINARY ITEMS
  - Gains/Losses
  Total Extraordinary: XXX

NET PROFIT (EBITDA + Extraordinary): XXX
```

**Source**: [ProfitLossService](src/modules/accounting/reports/services/profit-loss.service.ts)

### 3.5.4 Cash Flow Statement

**Purpose**: Show cash movements

**Structure**:
```
OPERATING ACTIVITIES
  + Net Income
  + Depreciation
  - Increase in AR
  + Decrease in AP
  = Cash from Operations: XXX

INVESTING ACTIVITIES
  - Purchase of Fixed Assets
  + Sale of Fixed Assets
  = Cash from Investing: XXX

FINANCING ACTIVITIES
  + Debt Proceeds
  - Debt Repayment
  + Equity Contributions
  = Cash from Financing: XXX

NET CHANGE IN CASH: XXX
+ Beginning Cash: XXX
= Ending Cash: XXX
```

**Source**: [CashFlowService](src/modules/accounting/reports/services/cash-flow.service.ts)

### 3.5.5 Aging Analysis (AP)

**Purpose**: Track supplier payment aging

**Format**:
| Supplier | Current (<30) | 30-60 Days | 60-90 Days | 90+ Days | Total |
|----------|-------------|----------|----------|---------|-------|

**Calculations**:
- Current = Invoice Date + 30 days >= Today
- 30-60 = Invoice Date + 30 to 60 days from Today
- 60-90 = Invoice Date + 60 to 90 days from Today
- 90+ = Invoice Date + 90+ days from Today

**Uses**: Track payment timeliness, vendor payment patterns

### 3.5.6 Aging Analysis (AR)

**Purpose**: Track customer collection aging

**Format**:
| Customer | Current (<30) | 30-60 Days | 60-90 Days | 90+ Days | Total |
|----------|-------------|----------|----------|---------|-------|

**Calculations**:
- Current = Invoice Date + Terms >= Today
- Overdue buckets calculated relative to invoice date + credit terms

**Uses**: Identify collection risks, focus follow-up efforts

## 3.6 Validation Rules

### 3.6.1 Payment Validation

| Validation | Rule | Error Message |
|-----------|------|----------------|
| Payment Amount | Must be positive, <= invoice total | "Invalid payment amount" |
| Payment Date | Must be today or past | "Payment date cannot be future" |
| Bank Account | If mode != Cash, must be provided | "Bank account required for this mode" |
| Payment Mode | Must be valid enum value | "Invalid payment mode" |
| Invoice Status | Cannot pay if invoice status = CANCELLED | "Cannot pay cancelled invoice" |
| Supplier | Must exist and be active | "Supplier not found" |
| Fiscal Period | Payment date must be within open period | "Period closed or invalid" |

### 3.6.2 Receipt Validation

| Validation | Rule | Error Message |
|-----------|------|----------------|
| Receipt Amount | Must be positive, decimal(15,2) | "Invalid receipt amount" |
| Receipt Date | Must be today or past | "Receipt date cannot be future" |
| Customer | Must exist and be active | "Customer not found" |
| Credit Limit | Receipt cannot exceed customer credit limit | "Credit limit exceeded" |
| Allocations | Sum of allocations must = receipt amount | "Allocation total mismatch" |
| Invoice Balance | Allocation cannot exceed outstanding invoice balance | "Allocation exceeds invoice balance" |
| Receipt Mode | If Bank/Cheque: bank details required | "Bank details required" |
| Bank Details | If mode = Bank/Cheque, must be provided | "Bank reference required" |

### 3.6.3 GL Entry Validation

| Validation | Rule | Error Message |
|-----------|------|----------------|
| Debit/Credit | Total debits must = total credits | "Entry not balanced" |
| Minimum Lines | Must have >= 2 lines | "Need minimum 2 lines" |
| Account Status | Account must allow posting | "Account locked from posting" |
| Account Exists | GL account must exist in COA | "Account not found in COA" |
| Entry Date | Must be within open fiscal period | "Period closed or invalid" |
| Amount Format | Decimal(15,2), positive | "Invalid amount format" |
| Fiscal Period | Must be explicitly specified | "Fiscal period required" |

### 3.6.4 DTO Validation (class-validator)

```typescript
// Example: CreateReceiptDto
export class CreateReceiptDto {
  @IsNotEmpty() // Cannot be null/undefined
  @IsNumber() // Must be a number
  client_id: number;

  @IsNotEmpty()
  @IsDateString() // ISO 8601 format
  receipt_date: string;

  @IsNotEmpty()
  @IsNumber()
  @Min(0.01) // Minimum amount
  receipt_amount: number;

  @IsNotEmpty()
  @IsEnum(ReceiptMode) // Must be valid enum value
  receipt_mode: ReceiptMode;

  @IsOptional()
  @IsNumber()
  bank_id?: number;
}
```

---

# DOCUMENT 4: TECHNICAL DESIGN DOCUMENT (TDD)

## 4.1 Architecture Overview

### 4.1.1 Layered Architecture

```
┌─────────────────────────────────────────────────────┐
│         API Layer (Controllers)                      │
│         - HTTP request handling                      │
│         - Request/response mapping                   │
│         - Status code handling                       │
└─────────────────┬───────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────┐
│         Business Logic Layer (Services)              │
│         - Core business logic                        │
│         - Business rule enforcement                  │
│         - Transaction management                     │
│         - Inter-module coordination                  │
└─────────────────┬───────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────┐
│         Data Access Layer (Repositories)             │
│         - Entity CRUD operations                     │
│         - Query building                             │
│         - Data persistence                           │
└─────────────────┬───────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────┐
│         Database Layer (TypeORM)                     │
│         - ORM mapping                                │
│         - Multiple database connections              │
│         - Transaction management                     │
└─────────────────────────────────────────────────────┘
```

### 4.1.2 NestJS Module Structure

```
app.module.ts
├── ConfigModule (Global)
├── TypeOrmModule (Multiple connections)
├── AuthModule
│   ├── AuthController
│   ├── AuthService
│   ├── UserServiceClient
│   └── Guards, DTOs
├── AccountingModule (Umbrella)
│   ├── CoaModule
│   │   ├── CoaController
│   │   ├── CoaService
│   │   └── CoaRepository
│   ├── ApModule
│   │   ├── ApController
│   │   ├── ApService
│   │   ├── ApPaymentRepository
│   │   ├── ApAuditRepository
│   │   └── Services (payment, slip, audit)
│   ├── ArModule
│   │   ├── ARController
│   │   ├── ARService
│   │   ├── ARReceiptRepository
│   │   └── Services (allocation, audit, etc.)
│   ├── PostingModule
│   │   ├── PostingEngineService
│   │   ├── EventPostingService
│   │   ├── JournalBuilderService
│   │   └── Repositories (journals, events)
│   ├── VoucherModule
│   ├── ReportsModule
│   ├── BankModule
│   ├── FxModule
│   └── ... (12+ submodules)
├── SystemModule
│   └── HealthController
└── DatabaseBootstrapModule
    ├── DatabaseBootstrapService
    ├── SeedManagerService
    └── Seeders (migrations, data)
```

### 4.1.3 Database Connections

**Connection 1: Accounts Database (Primary)**
```typescript
// Hosts all accounting-specific entities
TypeOrmModule.forRootAsync({
  name: 'default', // default connection
  host: DATABASE_HOST,
  database: DATABASE_NAME,
  autoLoadEntities: true,
  synchronize: false, // Manual migrations only
  entities: [
    GeneralLedgerEntry,
    JournalEntry,
    ApPayment,
    ARReceipt,
    // ... all accounting entities
  ]
})
```

**Connection 2: Users Database**
```typescript
TypeOrmModule.forRootAsync({
  name: 'users',
  host: USER_DB_HOST,
  database: USER_DB_NAME,
  autoLoadEntities: true,
  readOnly: false // Users DB supports writes (new users, password reset)
})
```

**Connection 3: Inventory Database**
```typescript
TypeOrmModule.forRootAsync({
  name: 'inventory',
  host: INVENTORY_DB_HOST,
  database: INVENTORY_DB_NAME,
  autoLoadEntities: true,
  readOnly: true // Accounts API reads suppliers only
})
```

**Connection 4: Sales Database**
```typescript
TypeOrmModule.forRootAsync({
  name: 'sales',
  host: SALES_DB_HOST,
  database: SALES_DB_NAME,
  autoLoadEntities: true,
  readOnly: true // Accounts API reads customers/invoices only
})
```

## 4.2 Design Patterns Used

### 4.2.1 Repository Pattern

**Purpose**: Encapsulate data access logic

**Example: CoaRepository**
```typescript
@Injectable()
export class CoaRepository {
  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly repository: Repository<ChartOfAccount>,
  ) {}

  async findById(id: number): Promise<ChartOfAccount | null> {
    return this.repository.findOne({ where: { id } });
  }

  async findByCode(code: string): Promise<ChartOfAccount | null> {
    return this.repository.findOne({ where: { code } });
  }

  async findActiveAccounts(): Promise<ChartOfAccount[]> {
    return this.repository.find({ where: { is_active: true } });
  }

  async findLockedAccounts(): Promise<ChartOfAccount[]> {
    return this.repository.find({ where: { is_locked: true } });
  }

  async save(entity: ChartOfAccount): Promise<ChartOfAccount> {
    return this.repository.save(entity);
  }
}
```

**Benefit**: Centralized query logic, easy testing via mocking

### 4.2.2 Service Layer Pattern

**Purpose**: Encapsulate business logic

**Example: ApService methods**
```typescript
@Injectable()
export class ApService {
  // Dependency injection of repositories
  constructor(
    private apPaymentRepository: ApPaymentRepository,
    private apAuditRepository: ApAuditRepository,
    private bankSlipGeneratorService: BankSlipGeneratorService,
    private postingService: PostingService,
  ) {}

  // Public business operations
  async getSuppliers(): Promise<SupplierResponse[]> {
    // Complex logic: query Inventory DB, enrich with GL data
  }

  async completePayment(paymentId: number, userId: number): Promise<void> {
    // Complex workflow: validate, post GL, update status, audit log
  }
}
```

**Benefit**: Clean separation of concerns, reusable business logic

### 4.2.3 DTO (Data Transfer Object) Pattern

**Purpose**: Validate & transform API payloads

**Example: CreateReceiptDto**
```typescript
export class CreateReceiptDto {
  @IsNotEmpty()
  @IsNumber()
  client_id: number;

  @IsNotEmpty()
  @IsDateString()
  receipt_date: string;

  @IsNotEmpty()
  @IsNumber()
  receipt_amount: number;

  @IsNotEmpty()
  @IsEnum(ReceiptMode)
  receipt_mode: ReceiptMode;

  // Optional fields
  @IsOptional()
  @IsNumber()
  bank_id?: number;
}

// Usage in controller
@Post('receipts')
async createReceipt(@Body() dto: CreateReceiptDto) {
  // DTO validation happens automatically
  return this.arService.createReceipt(dto);
}
```

**Benefits**: 
- Automatic validation via class-validator
- Request/response contract definition
- Type safety
- Documentation

### 4.2.4 Guard Pattern (Authorization)

**Purpose**: Enforce access control

**Example: AuthGuard (JWT validation)**
```typescript
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);
    
    // Validate JWT token
    // If invalid: return false → 401 Unauthorized
    // If valid: attach user to request → allow access
    
    return validateToken(token);
  }
}

// Usage
@Controller('ap')
export class ApController {
  @UseGuards(AuthGuard)
  @Post('payments')
  async createPayment(...) { ... }
}
```

**Status**: TODO - Implement role-based guards

### 4.2.5 Interceptor Pattern (Request/Response)

**Purpose**: Transform requests and responses

**Example: LoggingInterceptor**
```typescript
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url } = request;

    console.log(`${method} ${url}`);

    const start = Date.now();
    return next.handle().pipe(
      tap(() => {
        const duration = Date.now() - start;
        console.log(`${method} ${url} ${duration}ms`);
      }),
    );
  }
}
```

**Applied at**: main.ts via app.use()

### 4.2.6 Exception Filter Pattern

**Purpose**: Centralized error handling

**Example: AllExceptionsFilter**
```typescript
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = 500;
    let message = 'Internal server error';

    if (exception instanceof BadRequestException) {
      status = 400;
      message = exception.getResponse().toString();
    } else if (exception instanceof NotFoundException) {
      status = 404;
      message = 'Resource not found';
    }

    response.status(status).json({
      statusCode: status,
      message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}

// Register globally
app.useGlobalFilters(new AllExceptionsFilter());
```

### 4.2.7 Transaction Pattern (Event Posting)

**Purpose**: Ensure atomicity of multi-step operations

**Example: PostingEngineService**
```typescript
async post(eventCode: string, context: PostingContext): Promise<PostingResult> {
  const queryRunner = this.dataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    // Step 1: Build journal
    const { journal, lines } = await this.journalBuilderService.buildDraftJournal(
      eventCode,
      context,
      queryRunner, // Pass QueryRunner to use same transaction
    );

    // Step 2: Save journal (in transaction)
    const savedJournal = await this.saveJournal(queryRunner, journal);

    // Step 3: Post GL entries (in transaction)
    await this.postingService.postJournalWithManager(savedJournal.id, queryRunner.manager);

    // Step 4: Post-posting lifecycle
    await this.afterPosting(eventCode, context, savedJournal.id, queryRunner);

    // Commit all changes atomically
    await queryRunner.commitTransaction();

    return { status: 'SUCCESS', journalEntryId: savedJournal.id };
  } catch (error) {
    // Rollback all changes if any step fails
    await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}
```

**Benefit**: Ensures GL posting and all associated updates happen together or not at all

## 4.3 Entity Relationships

### 4.3.1 GL Entity Relationships

```
ChartOfAccount
├── parent_id → ChartOfAccount (self-referential)
└── (inverse) ← ChartOfAccount.children

GeneralLedgerEntry
├── account_id → ChartOfAccount
└── journal_entry_id → JournalEntry

JournalEntry
├── (inverse) ← JournalLine.journal_id
└── (inverse) ← GeneralLedgerEntry.journal_entry_id

JournalLine
├── journal_id → JournalEntry
└── account_id → ChartOfAccount
```

### 4.3.2 AP Entity Relationships

```
ApPayment
├── supplier_key → Supplier (from Inventory DB)
├── bank_id → Bank (from Users DB)
├── ledger_account_id → ChartOfAccount (GL mapping)
└── fiscal_period_id → FiscalPeriod

ApNotes (Debit/Credit Notes)
├── supplier_id → Supplier (from Inventory DB)
├── reference_invoice_id → Commercial Invoice (from Inventory DB)
└── fiscal_period_id → FiscalPeriod

ApAuditLog
└── payment_id → ApPayment
```

### 4.3.3 AR Entity Relationships

```
ARReceipt
├── client_id → Client (from Sales DB)
├── bank_id → Bank (from Users DB)
├── fiscal_period_id → FiscalPeriod
├── gl_journal_entry_id → JournalEntry
└── (inverse) ← ARReceiptAllocation.receipt_id

ARReceiptAllocation
├── receipt_id → ARReceipt
└── invoice_id → Sales Invoice (from Sales DB)

ARDebtorAccount
├── client_id → Client (from Sales DB)
└── ledger_account_id → ChartOfAccount (GL debtor account)

ARUnallocatedBalance
├── client_id → Client (from Sales DB)
└── type: BALANCE_TYPE enum
```

## 4.4 Middleware & Interceptors

### 4.4.1 CORS Middleware

```typescript
app.enableCors({
  origin: [
    'http://localhost:3232',
    'http://10.10.50.56:3232',
    'https://alchemdemo.tejgroup.in',
  ],
  credentials: true,
});
```

**Purpose**: Allow cross-origin requests from frontend

### 4.4.2 No-Cache Headers Middleware

```typescript
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});
```

**Purpose**: Prevent browser caching of sensitive financial data

### 4.4.3 Helmet Middleware

```typescript
// Installed via npm, not explicitly configured yet
// Provides security headers (X-Frame-Options, X-XSS-Protection, etc.)
```

**Purpose**: Add security HTTP headers

### 4.4.4 Compression Middleware

```typescript
// Installed via npm, enables gzip compression for responses
```

**Purpose**: Reduce response payload size

## 4.5 Configuration Management

### 4.5.1 Environment Variables (via ConfigService)

```typescript
// app.module.ts
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: '.env',
  validationSchema: Joi.object({
    NODE_ENV: Joi.string().valid('development', 'production', 'test'),
    APP_NAME: Joi.string().required(),
    APP_VERSION: Joi.string().required(),
    PORT: Joi.number().required(),
    API_PREFIX: Joi.string().required(),
    DATABASE_HOST: Joi.string().required(),
    DATABASE_PORT: Joi.number().required(),
    // ... 20+ more validations
  }),
})
```

**Files**:
- [env.config.ts](src/config/env.config.ts) - Joi schema
- [database.config.ts](src/config/database.config.ts) - DB connections
- [app.config.ts](src/config/app.config.ts) - App settings
- [auth.config.ts](src/config/auth.config.ts) - Auth settings
- [services.config.ts](src/config/services.config.ts) - External services

### 4.5.2 Environment Files

```bash
# .env (example)
NODE_ENV=development
APP_NAME=alchem-accounts-api
APP_VERSION=1.0.0
PORT=3000
API_PREFIX=api/v1

DATABASE_HOST=localhost
DATABASE_PORT=3306
DATABASE_NAME=accounts_db
DATABASE_USER=root
DATABASE_PASSWORD=

USER_DB_HOST=localhost
USER_DB_PORT=3306
USER_DB_NAME=users_db
USER_DB_USER=root
USER_DB_PASSWORD=

INVENTORY_DB_HOST=localhost
INVENTORY_DB_PORT=3306
INVENTORY_DB_NAME=inventory_db
INVENTORY_DB_USER=root
INVENTORY_DB_PASSWORD=

SALES_DB_HOST=localhost
SALES_DB_PORT=3306
SALES_DB_NAME=sales_db
SALES_DB_USER=root
SALES_DB_PASSWORD=

TYPEORM_SYNCHRONIZE=false
TYPEORM_LOGGING=false
DB_BOOTSTRAP_MODE=off
```

## 4.6 Dependency Injection

### 4.6.1 NestJS DI Container

**Constructor Injection Pattern**:
```typescript
@Injectable()
export class ApService {
  constructor(
    @InjectDataSource() private defaultDataSource: DataSource,
    @InjectDataSource('inventory') private inventoryDataSource: DataSource,
    private apPaymentRepository: ApPaymentRepository,
    private bankSlipGeneratorService: BankSlipGeneratorService,
    private postingService: PostingService,
  ) {
    // Dependencies automatically injected by NestJS
  }
}
```

**Benefits**:
- Loose coupling (depend on interfaces, not implementations)
- Easy to test (mock dependencies)
- Central container management
- Module-level provider registration

### 4.6.2 Provider Registration

```typescript
@Module({
  imports: [TypeOrmModule.forFeature([ChartOfAccount])],
  providers: [
    CoaService,
    CoaRepository,
    CoaController, // Controllers can also be providers
  ],
  controllers: [CoaController],
  exports: [CoaService], // Export for use in other modules
})
export class CoaModule {}
```

## 4.7 Error Handling & Validation

### 4.7.1 Error Hierarchy

```
Exception (NestJS base)
├── BadRequestException (400)
├── UnauthorizedException (401)
├── ForbiddenException (403)
├── NotFoundException (404)
├── ConflictException (409)
└── InternalServerErrorException (500)
```

### 4.7.2 Validation Pipeline

```typescript
// Step 1: DTO Validation (via class-validator decorators)
@Post('receipts')
async createReceipt(@Body() dto: CreateReceiptDto) {
  // If validation fails, NestJS throws BadRequestException with details
  // If valid, proceed to controller logic
}

// Step 2: Business Logic Validation
async createReceipt(dto: CreateReceiptDto): Promise<ARReceipt> {
  // Check customer exists
  if (!customer) throw new NotFoundException('Customer not found');

  // Check credit limit
  if (dto.receipt_amount > customer.credit_limit) {
    throw new BadRequestException('Credit limit exceeded');
  }

  // All validation passed, proceed
  return this.create(dto);
}
```

### 4.7.3 Exception Response Format

```json
{
  "status": "error",
  "message": "Detailed error message",
  "errors": [
    {"field": "amount", "message": "Must be positive"},
    {"field": "bank_id", "message": "Bank account not found"}
  ],
  "timestamp": "2024-03-15T10:30:00Z",
  "path": "/api/v1/ar/receipts"
}
```

---

Due to token limits, I need to continue in a new file. Let me save this progress and create additional documents.
