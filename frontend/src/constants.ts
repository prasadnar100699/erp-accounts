import { Invoice, LedgerEntry, SyncJob, AuditLogEntry } from './types/types';

export const MOCK_INVOICES: Invoice[] = [
  { id: '1', number: 'SINV-2024-001', date: '2024-05-01', entity: 'Global Health Ltd', amount: 45000, currency: 'USD', status: 'Paid', fxRate: 1.0, amountBase: 45000 },
  { id: '2', number: 'SINV-2024-002', date: '2024-05-04', entity: 'EuroPharma Distribution', amount: 12500, currency: 'EUR', status: 'Unpaid', fxRate: 1.08, amountBase: 13500 },
  { id: '3', number: 'SINV-2024-003', date: '2024-04-20', entity: 'SwissMed Import Co', amount: 89000, currency: 'CHF', status: 'Overdue', fxRate: 1.10, amountBase: 97900 },
  { id: '4', number: 'SINV-2024-004', date: '2024-05-10', entity: 'London BioScience', amount: 22000, currency: 'GBP', status: 'Unpaid', fxRate: 1.25, amountBase: 27500 },
  { id: '5', number: 'SINV-2024-005', date: '2024-05-12', entity: 'Tokyo Health Network', amount: 1500000, currency: 'JPY', status: 'Paid', fxRate: 0.0064, amountBase: 9600 },
  // Added INR and BIF examples
  { id: '6', number: 'SINV-2024-006', date: '2024-05-20', entity: 'India Supply Pvt Ltd', amount: 120000, currency: 'INR', status: 'Unpaid', fxRate: 0.012, amountBase: 1440 },
  { id: '7', number: 'SINV-2024-007', date: '2024-05-22', entity: 'Burundi Traders', amount: 5000000, currency: 'BIF', status: 'Paid', fxRate: 0.00051, amountBase: 2550 },
];

export const MOCK_LEDGER: LedgerEntry[] = [
  { id: '101', date: '2024-05-01', account: '1200 - Accounts Receivable', description: 'Sales Invoice SINV-2024-001', debit: 45000, credit: 0, balance: 45000, reference: 'SINV-2024-001' },
  { id: '102', date: '2024-05-01', account: '4100 - Sales Revenue', description: 'Sales Invoice SINV-2024-001', debit: 0, credit: 45000, balance: -45000, reference: 'SINV-2024-001' },
  { id: '103', date: '2024-05-02', account: '1100 - Bank Account (Main)', description: 'Payment for SINV-2024-001', debit: 45000, credit: 0, balance: 45000, reference: 'PAY-001' },
  { id: '104', date: '2024-05-02', account: '1200 - Accounts Receivable', description: 'Payment for SINV-2024-001', debit: 0, credit: 45000, balance: 0, reference: 'PAY-001' },
];

export const MOCK_SYNC_LOGS: SyncJob[] = [
  { id: 'S-001', type: 'Sales Invoices', startTime: '2024-05-15 08:00:12', duration: '12s', status: 'Success', records: 145 },
  { id: 'S-002', type: 'Purchase Bills', startTime: '2024-05-15 08:10:45', duration: '45s', status: 'Success', records: 88 },
  { id: 'S-003', type: 'Master Data', startTime: '2024-05-15 09:00:00', duration: '2s', status: 'Failed', records: 0 },
  { id: 'S-004', type: 'FX Rates', startTime: '2024-05-15 10:30:15', duration: '5s', status: 'Success', records: 12 },
  { id: 'S-005', type: 'Customer Sync', startTime: '2024-05-15 12:00:00', duration: '1m 20s', status: 'In Progress', records: 240 },
];

export const MOCK_AUDIT_TRAIL: AuditLogEntry[] = [
  { id: 'A-1001', timestamp: '2024-05-15 14:45:22', user: 'John Doe', action: 'Approved Payment', module: 'Payables', details: 'PAY-2024-053 ($22,000.00)', ipAddress: '192.168.1.45' },
  { id: 'A-1002', timestamp: '2024-05-15 14:12:05', user: 'Jane Smith', action: 'Created Journal', module: 'Journals', details: 'JV-24-004 (Payroll Accrual)', ipAddress: '192.168.1.52' },
  { id: 'A-1003', timestamp: '2024-05-15 13:55:10', user: 'John Doe', action: 'Modified FX Rate', module: 'Settings', details: 'EUR/USD changed to 1.0850', ipAddress: '192.168.1.45' },
  { id: 'A-1004', timestamp: '2024-05-15 12:30:44', user: 'System', action: 'Auto-Post Ledger', module: 'Ledger', details: 'Automated post from SINV-2024-005', ipAddress: '127.0.0.1' },
];

export const CHART_OF_ACCOUNTS = {
  'Assets': {
    'Current Assets': ['1100 - Bank Account', '1200 - Accounts Receivable', '1300 - Inventory (Value Only)'],
    'Fixed Assets': ['1500 - Machinery', '1600 - Office Equipment']
  },
  'Liabilities': {
    'Current Liabilities': ['2100 - Accounts Payable', '2200 - Tax Payable'],
    'Long-term Liabilities': ['2500 - Bank Loan']
  },
  'Equity': ['3100 - Capital', '3200 - Retained Earnings'],
  'Income': ['4100 - Sales Revenue', '4200 - Service Income'],
  'Expenses': ['5100 - Cost of Goods Sold', '5200 - Operating Expenses']
};
