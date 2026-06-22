// This file provides a mock for supplier payments for demo/testing.
import { Payment } from './SupplierDetailsDialog';

// Example mock data for supplier payments
const supplierPaymentsMock: Record<string, Payment[]> = {
  '1': [
    { id: 'p1', date: '2025-12-01', amount: 50000, status: 'done', description: 'Advance payment' },
    { id: 'p2', date: '2026-01-15', amount: 80000, status: 'remaining', description: 'Balance due' },
  ],
  '2': [
    { id: 'p3', date: '2025-11-20', amount: 95000, status: 'done', description: 'Full payment' },
  ],
};

export default supplierPaymentsMock;
