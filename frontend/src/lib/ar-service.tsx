// frontend/src/lib/ar-service.tsx
/*
 * AR MODULE - FRONTEND INTEGRATION GUIDE
 * 
 * React/TypeScript Integration Examples
 * 
 * ========================================
 * TABLE OF CONTENTS
 * 
 * 1. API Service Layer
 * 2. React Hooks
 * 3. Component Examples
 * 4. State Management
 * 5. Error Handling
 * 6. Form Validation
 * 7. UI Patterns
 */

import axios, { AxiosInstance } from 'axios';
import { getApiBaseUrl } from './apiConfig';
import { formatDateTime } from './dateFormat';
import { formatCurrency } from './currencyFormatting';

// ========================================
// 1. API SERVICE LAYER
// ========================================

/*
AR API Service - Centralized HTTP client

Use this service to interact with AR backend APIs.
Handles:
- Base URL configuration
- Authentication headers
- Error handling
- Response formatting
- Pagination
*/

const API_BASE_URL = getApiBaseUrl();

interface ARReceipt {
  receipt_id: number;
  receipt_no: string;
  source_invoice_id: number;
  invoice_no: string;
  invoice_date: string;
  client_id: number;
  company_key: string;
  receipt_date: string;
  receipt_amount: number;
  currency_code: string;
  exchange_rate: number;
  base_amount: number;
  receipt_mode: 'CASH' | 'BANK' | 'RTGS' | 'NEFT' | 'SWIFT' | 'LC' | 'CHEQUE' | 'DD';
  bank_reference?: string;
  proof_file_path?: string;
  receipt_status: 'RECEIPT_CREATED' | 'RECEIPT_CONFIRMED' | 'RECEIPT_REVERSED';
  snapshot_locked: boolean;
  gl_journal_entry_id?: number;
  created_by: string;
  created_at: string;
  confirmed_by?: string;
  confirmed_at?: string;
  reversed_by?: string;
  reversed_at?: string;
}

interface InvoicePaymentStatus {
  source_invoice_id: number;
  invoice_no: string;
  invoice_amount: number;
  received_amount: number;
  outstanding_amount: number;
  payment_status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
  days_outstanding: number;
  aging_bucket: '0-30' | '31-60' | '61-90' | '90+';
  gl_reconciled: boolean;
}

interface ARAging {
  client_id: number;
  client_name: string;
  total_outstanding: number;
  currency_code: string;
  days_0_30: number;
  days_31_60: number;
  days_61_90: number;
  days_90_plus: number;
  buckets: Array<{
    bucket_name: string;
    count: number;
    total_amount: number;
  }>;
  computed_date: string;
}

class ARService {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: `${API_BASE_URL}/ar`,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Add auth token to requests
    this.api.interceptors.request.use((config) => {
      const token = localStorage.getItem('auth_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });
  }

  // ===== Receipt Operations =====

  // Create a receipt
  async createReceipt(data: {
    source_invoice_id: number;
    invoice_no: string;
    invoice_date: string;
    client_id: number;
    company_key: string;
    receipt_date: string;
    receipt_amount: number;
    currency_code: string;
    exchange_rate: number;
    receipt_mode: string;
    bank_reference?: string;
  }): Promise<ARReceipt> {
    try {
      const response = await this.api.post<ARReceipt>('/receipts', data);
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // Get receipt by ID
  async getReceipt(receipt_id: number): Promise<ARReceipt> {
    try {
      const response = await this.api.get<ARReceipt>(`/receipts/${receipt_id}`);
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // List receipts with filters
  async listReceipts(params?: {
    client_id?: number;
    status?: string;
    date_from?: string;
    date_to?: string;
    fiscal_period_id?: number;
    skip?: number;
    limit?: number;
  }): Promise<{ data: ARReceipt[]; total: number; skip: number; limit: number }> {
    try {
      const response = await this.api.get<any>('/receipts', { params });
      const payload = response.data || {};
      const list = (payload.data || []).map((r: any) => ({
        ...r,
        receipt_amount: typeof r.receipt_amount === 'string' ? parseFloat(r.receipt_amount) : r.receipt_amount,
      }));

      return {
        data: list,
        total: payload.total || 0,
        skip: payload.skip || 0,
        limit: payload.limit || params?.limit || 100,
      };
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // Confirm a receipt
  async confirmReceipt(
    receipt_id: number,
    data: {
      proof_file_path?: string;
      proof_notes?: string;
    }
  ): Promise<ARReceipt> {
    try {
      const response = await this.api.post<ARReceipt>(
        `/receipts/${receipt_id}/confirm`,
        data
      );
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // Reverse a receipt
  async reverseReceipt(
    receipt_id: number,
    data: { reversal_reason: string }
  ): Promise<ARReceipt> {
    try {
      const response = await this.api.post<ARReceipt>(
        `/receipts/${receipt_id}/reverse`,
        data
      );
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // ===== Invoice Payment Status =====

  // Get invoice payment status
  async getInvoicePaymentStatus(invoice_id: number): Promise<InvoicePaymentStatus> {
    try {
      const response = await this.api.get<InvoicePaymentStatus>(
        `/invoices/${invoice_id}/payment-status`
      );
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // ===== AR Aging =====

  // Get AR aging for client
  async getClientAging(client_id: number): Promise<ARAging> {
    try {
      const response = await this.api.get<ARAging>(`/clients/${client_id}/aging`);
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // ===== Audit Trail =====

  // Get audit trail for receipt
  async getAuditTrail(
    receipt_id: number,
    limit: number = 100
  ): Promise<{ receipt_id: number; audit_logs: any[]; total: number }> {
    try {
      const response = await this.api.get<any>(
        `/receipts/${receipt_id}/audit-trail`,
        { params: { limit } }
      );
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // Allocate a receipt
  async allocateReceipt(
    receipt_id: number,
    data: {
      allocation_type: 'AGAINST_INVOICE' | 'ON_ACCOUNT' | 'ADVANCE';
      allocations?: Array<{ invoice_state_id: number; allocated_amount: number }>;
    }
  ): Promise<any> {
    try {
      const response = await this.api.post<any>(`/receipts/${receipt_id}/allocate`, data);
      return response.data;
    } catch (error) {
      throw this.handleError(error);
    }
  }

  // ===== Error Handling =====

  private handleError(error: any): Error {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const message = error.response?.data?.detail || error.message;

      switch (status) {
        case 400:
          return new Error(`Validation Error: ${message}`);
        case 404:
          return new Error(`Not Found: ${message}`);
        case 409:
          return new Error(`Conflict: ${message}`);
        case 500:
          return new Error(`Server Error: ${message}`);
        default:
          return new Error(message || 'An error occurred');
      }
    }
    return error;
  }
}

export const arService = new ARService();


// ========================================
// 2. REACT HOOKS
// ========================================

/*
Custom Hooks for AR operations

- useReceipts: Fetch and manage receipts
- useCreateReceipt: Create new receipt
- useConfirmReceipt: Confirm receipt
- useInvoicePaymentStatus: Get payment status
- useClientAging: Get AR aging
- useAuditTrail: Get audit logs
*/

import { useState, useEffect, useCallback } from 'react';

// Hook: List Receipts
export function useReceipts(filters?: {
  client_id?: number;
  status?: string;
}) {
  const [receipts, setReceipts] = useState<ARReceipt[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageSize] = useState(100);
  const [pageIndex, setPageIndex] = useState(0);

  const fetchReceipts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await arService.listReceipts({
        ...filters,
        skip: pageIndex * pageSize,
        limit: pageSize,
      });
      setReceipts(result.data);
      setTotal(result.total);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, pageIndex, pageSize]);

  useEffect(() => {
    fetchReceipts();
  }, [fetchReceipts]);

  return { receipts, total, loading, error, pageIndex, setPageIndex, refetch: fetchReceipts };
}

// Hook: Create Receipt
export function useCreateReceipt() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createReceipt = useCallback(
    async (data: Parameters<typeof arService.createReceipt>[0]) => {
      setLoading(true);
      setError(null);
      try {
        const result = await arService.createReceipt(data);
        return result;
      } catch (err: any) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { createReceipt, loading, error };
}

// Hook: Confirm Receipt
export function useConfirmReceipt() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmReceipt = useCallback(
    async (receipt_id: number) => {   // ← only id
      setLoading(true);
      setError(null);
      try {
        const result = await arService.confirmReceipt(receipt_id, {});
        return result;
      } catch (err: any) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { confirmReceipt, loading, error };
}

// Hook: Get Invoice Payment Status
export function useInvoicePaymentStatus(invoice_id?: number) {
  const [status, setStatus] = useState<InvoicePaymentStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!invoice_id) return;

    const fetch = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await arService.getInvoicePaymentStatus(invoice_id);
        setStatus(result);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetch();
  }, [invoice_id]);

  return { status, loading, error };
}

// Hook: Get Client AR Aging
export function useClientAging(client_id?: number) {
  const [aging, setAging] = useState<ARAging | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!client_id) return;

    const fetch = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await arService.getClientAging(client_id);
        setAging(result);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetch();
  }, [client_id]);

  return { aging, loading, error };
}

// Hook: Get Audit Trail
export function useAuditTrail(receipt_id?: number) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!receipt_id) return;

    const fetch = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await arService.getAuditTrail(receipt_id);
        setLogs(result.audit_logs);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetch();
  }, [receipt_id]);

  return { logs, loading, error };
}

// Hook: Allocate Receipt
export function useAllocateReceipt() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allocateReceipt = useCallback(async (receipt_id: number, data: Parameters<ARService['allocateReceipt']>[1]) => {
    setLoading(true);
    setError(null);
    try {
      const result = await arService.allocateReceipt(receipt_id, data as any);
      return result;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { allocateReceipt, loading, error };
}


// ========================================
// 3. COMPONENT EXAMPLES
// ========================================

/*
ReceivePaymentModal Component

Allows user to create a new receipt against an invoice.

Props:
- invoice: Invoice details
- onSuccess: Callback after successful creation
- onClose: Callback to close modal
*/

import React from 'react';

interface ReceivePaymentModalProps {
  invoice: any;
  onSuccess?: (receipt: ARReceipt) => void;
  onClose?: () => void;
}

export function ReceivePaymentModal({
  invoice,
  onSuccess,
  onClose,
}: ReceivePaymentModalProps) {
  const { createReceipt, loading, error } = useCreateReceipt();
  const [formData, setFormData] = useState({
    receipt_date: new Date().toISOString().split('T')[0],
    receipt_amount: invoice.outstanding_amount || 0,
    currency_code: 'BIF',
    exchange_rate: 1.0,
    receipt_mode: 'BANK',
    bank_reference: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const receipt = await createReceipt({
        source_invoice_id: invoice.sales_inv_id,
        invoice_no: invoice.sales_inv_no,
        invoice_date: invoice.invoice_date,
        client_id: invoice.client_id,
        company_key: invoice.company_key,
        receipt_date: formData.receipt_date,
        receipt_amount: parseFloat(formData.receipt_amount.toString()),
        currency_code: formData.currency_code,
        exchange_rate: parseFloat(formData.exchange_rate.toString()),
        receipt_mode: formData.receipt_mode,
        bank_reference: formData.bank_reference,
      });

      onSuccess?.(receipt);
      onClose?.();
    } catch (err) {
      // Error handled by hook
      console.error('Failed to create receipt:', err);
    }
  };

  return (
    <div className="modal">
      <div className="modal-content">
        <h2>Receive Payment</h2>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={handleSubmit}>
          {/* Invoice Details (Read-Only) */}
          <fieldset disabled>
            <label>
              Invoice Number
              <input value={invoice.sales_inv_no} />
            </label>
            <label>
              Amount Due
              <input value={invoice.outstanding_amount} />
            </label>
          </fieldset>

          {/* Receipt Details */}
          <label>
            Receipt Date
            <input
              type="date"
              value={formData.receipt_date}
              onChange={(e) =>
                setFormData({ ...formData, receipt_date: e.target.value })
              }
              required
            />
          </label>

          <label>
            Amount Received
            <input
              type="number"
              step="0.01"
              value={formData.receipt_amount}
              onChange={(e) =>
                setFormData({ ...formData, receipt_amount: parseFloat(e.target.value) })
              }
              max={invoice.outstanding_amount}
              required
            />
          </label>

          <label>
            Receipt Mode
            <select
              value={formData.receipt_mode}
              onChange={(e) =>
                setFormData({ ...formData, receipt_mode: e.target.value })
              }
            >
              <option>CASH</option>
              <option>BANK</option>
              <option>RTGS</option>
              <option>NEFT</option>
              <option>SWIFT</option>
              <option>CHEQUE</option>
            </select>
          </label>

          {(formData.receipt_mode === 'CHEQUE' || formData.receipt_mode === 'RTGS') && (
            <label>
              Reference Number
              <input
                value={formData.bank_reference}
                onChange={(e) =>
                  setFormData({ ...formData, bank_reference: e.target.value })
                }
                placeholder="Cheque no / RTGS ref"
              />
            </label>
          )}

          <div className="form-actions">
            <button type="submit" disabled={loading}>
              {loading ? 'Creating...' : 'Create Receipt'}
            </button>
            <button type="button" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


/*
ARAgingReport Component

Shows aging buckets for customer analysis.
*/

export function ARAgingReport({ client_id }: { client_id: number }) {
  const { aging, loading, error } = useClientAging(client_id);

  if (loading) return <div>Loading aging report...</div>;
  if (error) return <div className="error">Error: {error}</div>;
  if (!aging) return <div>No data</div>;

  return (
    <div className="aging-report">
      <h3>{aging.client_name} - AR Aging</h3>

      <div className="summary">
        <div className="total">
          Total Outstanding: <strong>{aging.total_outstanding}</strong>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Bucket</th>
            <th>Count</th>
            <th>Amount</th>
            <th>Percentage</th>
          </tr>
        </thead>
        <tbody>
          {aging.buckets.map((bucket) => (
            <tr key={bucket.bucket_name}>
              <td>{bucket.bucket_name} days</td>
              <td>{bucket.count}</td>
              <td>${formatCurrency(bucket.total_amount)}</td>
              <td>
                {(
                  (bucket.total_amount / aging.total_outstanding) * 100
                ).toFixed(1)}
                %
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


/*
ReceiptAuditTrail Component

Shows complete audit history for receipt.
*/

export function ReceiptAuditTrail({ receipt_id }: { receipt_id: number }) {
  const { logs, loading, error } = useAuditTrail(receipt_id);

  if (loading) return <div>Loading audit trail...</div>;
  if (error) return <div className="error">Error: {error}</div>;

  return (
    <div className="audit-trail">
      <h3>Audit Trail</h3>

      <timeline>
        {logs.map((log) => (
          <timeline-item key={log.log_id}>
            <div className="timestamp">{formatDateTime(log.performed_at)}</div>
            <div className="action">{log.action}</div>
            <div className="user">{log.performed_by}</div>
            {log.change_description && (
              <div className="description">{log.change_description}</div>
            )}
            {log.ip_address && (
              <div className="ip-address">IP: {log.ip_address}</div>
            )}
          </timeline-item>
        ))}
      </timeline>
    </div>
  );
}


/*
InvoicePaymentStatusBadge Component

Visual indicator of invoice payment status.
*/

export function InvoicePaymentStatusBadge({ invoiceId }: { invoiceId: number }) {
  const { status, loading, error } = useInvoicePaymentStatus(invoiceId);

  if (loading) return <span className="badge loading">...</span>;
  if (error) return <span className="badge error">Error</span>;
  if (!status) return null;

  const statusClass = {
    UNPAID: 'badge-danger',
    PARTIALLY_PAID: 'badge-warning',
    PAID: 'badge-success',
  }[status.payment_status] || 'badge-info';

  return (
    <div className="payment-status">
      <span className={`badge ${statusClass}`}>{status.payment_status}</span>
      <span className="aging" title={`${status.days_outstanding} days old`}>
        {status.aging_bucket}
      </span>
    </div>
  );
}