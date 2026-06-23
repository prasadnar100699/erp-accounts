// frontend/src/lib/ar-utils.ts

import {
  ARCustomer,
  Invoice,
  CustomerLedgerEntry,
  AgingBucket,
  ARAgingData,
} from '../types/ar.types';

// ─────────────────────────────────────────────────────────────────────────────
// Formatting Utilities
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Formats a number as Burundian Franc (FBu) with 2 decimal places.
 * @param value The number to format
 * @param showSymbol Whether to include the FBu symbol (default: true)
 * @returns Formatted string like "FBu 1,23,456.78" or "1,23,456.78"
 */
export const formatCurrency = (value: number | null | undefined, showSymbol = true): string => {
  if (value == null || isNaN(value)) return showSymbol ? 'FBu 0.00' : '0.00';

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

  return showSymbol ? `FBu ${formatted}` : formatted;
};

/**
 * Formats a number with Indian grouping (no decimals)
 * @param value Number to format
 * @returns String like "1,23,456"
 */
export const formatNumber = (value: number | null | undefined): string => {
  if (value == null || isNaN(value)) return '0';
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
};

/**
 * Safely formats a date string or Date object to "18 Feb 2024" format.
 * Handles null, undefined, invalid dates, and partial ISO strings gracefully.
 * @param dateInput Any date-like value (string, Date, null, etc.)
 * @returns Formatted date or '—' if invalid/missing
 */
export const formatDate = (dateInput: any): string => {
  if (!dateInput) return '—';

  let date: Date | null = null;

  // If it's already a Date object
  if (dateInput instanceof Date) {
    date = dateInput;
  }
  // Handle string input (ISO or partial)
  else if (typeof dateInput === 'string') {
    const cleaned = dateInput.trim().replace(/\.\d{6}(Z|[+-]\d{2}:\d{2})?$/, '');
    date = new Date(cleaned);
  }

  // Check if date is valid
  if (!date || isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
};

/**
 * Full date format: "18 February 2024"
 */
export const formatDateFull = (dateInput: any): string => {
  if (!dateInput) return '—';

  let date: Date | null = null;

  if (dateInput instanceof Date) {
    date = dateInput;
  } else if (typeof dateInput === 'string') {
    const cleaned = dateInput.trim().replace(/\.\d{6}(Z|[+-]\d{2}:\d{2})?$/, '');
    date = new Date(cleaned);
  }

  if (!date || isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
};

// ─────────────────────────────────────────────────────────────────────────────
// Aging & Status Utilities
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Calculates aging bucket based on invoice date (days overdue)
 */
export const calculateAgingBucket = (invoiceDate: string | null | undefined): AgingBucket => {
  if (!invoiceDate) return '0-30';

  const today = new Date();
  const invoice = new Date(invoiceDate);
  if (isNaN(invoice.getTime())) return '0-30';

  const diffTime = today.getTime() - invoice.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays <= 30) return '0-30';
  if (diffDays <= 60) return '31-60';
  if (diffDays <= 90) return '61-90';
  return '90+';
};

/**
 * Returns Tailwind class for aging badge background/text color
 */
export const getAgingBucketColor = (bucket: AgingBucket | string | null | undefined): string => {
  const colors: Record<string, string> = {
    '0-30': 'bg-green-100 text-green-800',
    '31-60': 'bg-yellow-100 text-yellow-800',
    '61-90': 'bg-orange-100 text-orange-800',
    '90+': 'bg-red-100 text-red-800',
    '91+': 'bg-red-100 text-red-800',  // Handle backend format
  };
  const normalizedBucket = (bucket || '0-30').toString();
  return colors[normalizedBucket] || 'bg-green-100 text-green-800';
};

/**
 * Human-readable label for aging bucket
 */
export const getAgingBucketLabel = (bucket: AgingBucket | string | null | undefined): string => {
  const labels: Record<string, string> = {
    '0-30': '0-30 Days',
    '31-60': '31-60 Days',
    '61-90': '61-90 Days',
    '90+': '90+ Days',
    '91+': '90+ Days',  // Handle backend format as well
  };
  const normalizedBucket = (bucket || '0-30').toString();
  return labels[normalizedBucket] || '0-30 Days';
};

/**
 * Status badge color mapping for invoice/payment status
 */
export const getStatusColor = (status: string): string => {
  const colors: Record<string, string> = {
    // Old statuses (for backward compatibility)
    draft: 'bg-gray-100 text-gray-800',
    issued: 'bg-blue-100 text-blue-800',
    partial: 'bg-yellow-100 text-yellow-800',
    paid: 'bg-green-100 text-green-800',
    overdue: 'bg-red-100 text-red-800',
    UNPAID: 'bg-red-100 text-red-800',
    PARTIALLY_PAID: 'bg-yellow-100 text-yellow-800',
    PAID: 'bg-green-100 text-green-800',

    // NEW Statuses for Customer Payment Receiving
    'NOT RECEIVED': 'bg-red-100 text-red-700 border-red-200',
    'PARTIALLY RECEIVED': 'bg-amber-100 text-amber-700 border-amber-200',
    'RECEIVED': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  };
  
  return colors[status] || 'bg-gray-100 text-gray-800';
};

// ─────────────────────────────────────────────────────────────────────────────
// Calculation Utilities
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Calculate credit utilization percentage
 */
export const calculateCreditUtilization = (customer: ARCustomer): number => {
  if (!customer.creditLimit || customer.creditLimit === 0) return 0;
  return (customer.creditTotal / customer.creditLimit) * 100;
};

/**
 * Days since last payment (returns 0 if no date)
 */
export const daysSinceLastPayment = (dateInput: any): number => {
  if (!dateInput) return 0;

  const today = new Date();
  const lastPayment = new Date(dateInput);

  if (isNaN(lastPayment.getTime())) return 0;

  const diffTime = today.getTime() - lastPayment.getTime();
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
};

// ─────────────────────────────────────────────────────────────────────────────
// Filter & Sort Utilities
// ─────────────────────────────────────────────────────────────────────────────

export const filterCustomersBySearch = (customers: ARCustomer[], search: string): ARCustomer[] => {
  if (!search.trim()) return customers;
  const lower = search.toLowerCase();
  return customers.filter(
    (c) =>
      c.name.toLowerCase().includes(lower) ||
      (c.code || '').toLowerCase().includes(lower) ||
      (c.email || '').toLowerCase().includes(lower)
  );
};

export const filterCustomersByAgingBucket = (
  customers: ARCustomer[],
  bucket: AgingBucket,
): ARCustomer[] => {
  if (bucket === 'all') return customers;
  return customers.filter((c) => c.agingStatus === bucket);
};

export const sortCustomersByOutstanding = (
  customers: ARCustomer[],
  ascending = false,
): ARCustomer[] => {
  return [...customers].sort((a, b) =>
    ascending
      ? (a.totalOutstanding || 0) - (b.totalOutstanding || 0)
      : (b.totalOutstanding || 0) - (a.totalOutstanding || 0)
  );
};

export const sortCustomersByName = (customers: ARCustomer[], ascending = true): ARCustomer[] => {
  return [...customers].sort((a, b) =>
    ascending ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
  );
};

export const sortInvoicesByDate = (invoices: Invoice[], ascending = false): Invoice[] => {
  return [...invoices].sort((a, b) => {
    const dateA = a.invoice_date || a.invoiceDate || '';
    const dateB = b.invoice_date || b.invoiceDate || '';
    const timeA = dateA ? new Date(dateA).getTime() : 0;
    const timeB = dateB ? new Date(dateB).getTime() : 0;
    return ascending ? timeA - timeB : timeB - timeA;
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// Ledger & Totals Utilities
// ─────────────────────────────────────────────────────────────────────────────

export const calculateLedgerTotals = (entries: CustomerLedgerEntry[]) => {
  const totalDebit = entries.reduce((sum, e) => sum + (e.debit || 0), 0);
  const totalCredit = entries.reduce((sum, e) => sum + (e.credit || 0), 0);
  const closingBalance = entries.length > 0 ? entries[entries.length - 1].balance || 0 : 0;

  return { totalDebit, totalCredit, closingBalance };
};

// ─────────────────────────────────────────────────────────────────────────────
// CSV Export
// ─────────────────────────────────────────────────────────────────────────────

export const generateCSVFromCustomers = (customers: ARCustomer[]): string => {
  const headers = [
    'Debtor Name',
    'Code',
    'Credit Limit',
    'Debit Total',
    'Credit Total',
    'Unallocated',
    'Outstanding',
    'Open Invoices',
    'Aging Status',
  ];

  const rows = customers.map((c) => [
    c.name,
    c.code || '',
    c.creditLimit || 0,
    c.debitTotal || 0,
    c.creditTotal || 0,
    c.unallocatedAmount || 0,
    c.totalOutstanding || 0,
    c.openInvoicesCount || 0,
    c.agingStatus || '—',
  ]);

  return [headers, ...rows].map(row => row.map(v => `"${v}"`).join(',')).join('\n');
};

// ─────────────────────────────────────────────────────────────────────────────
// Validation Utilities
// ─────────────────────────────────────────────────────────────────────────────

export const validatePaymentAmount = (
  amount: number,
  totalOutstanding: number,
): { valid: boolean; message?: string } => {
  if (amount <= 0) {
    return { valid: false, message: 'Amount must be greater than zero' };
  }
  if (amount > totalOutstanding) {
    return {
      valid: false,
      message: `Amount cannot exceed outstanding balance of ${formatCurrency(totalOutstanding)}`,
    };
  }
  return { valid: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// Payment Mode / Type Labels
// ─────────────────────────────────────────────────────────────────────────────

export const getPaymentModeLabel = (mode: string): string => {
  const map: Record<string, string> = {
    cheque: 'Cheque',
    cash: 'Cash',
    'bank-transfer': 'Bank Transfer',
    online: 'Online Payment',
    card: 'Card Payment',
    rtgs: 'RTGS',
    neft: 'NEFT',
  };
  return map[mode.toLowerCase()] || mode;
};

export const getPaymentTypeLabel = (type: string): string => {
  const map: Record<string, string> = {
    'against-invoice': 'Against Invoice',
    'on-account': 'On Account',
    advance: 'Advance',
  };
  return map[type.toLowerCase()] || type;
};