// ──────────────────────────────────────────────────────────────
// Manual Receipts API functions
import dayjs from 'dayjs';

export const fetchManualReceipts = async (filters: any) => {
  try {
    const params = {};
    if (filters.dateFrom) params['from'] = dayjs(filters.dateFrom).format('YYYY-MM-DD');
    if (filters.dateTo)   params['to']   = dayjs(filters.dateTo).format('YYYY-MM-DD');
    if (filters.search)   params['search'] = filters.search;
    if (filters.modes?.length)    params['modes'] = filters.modes.join(',');
    if (filters.ledgerGroups?.length) params['ledger_groups'] = filters.ledgerGroups.join(',');
    if (filters.status)   params['status'] = filters.status;
    const response = await api.get('/accounting/manual-receipts', { params });
    return response.data.receipts || [];
  } catch (error) {
    console.error('Failed to fetch manual receipts:', error);
    throw error;
  }
};

export const fetchSummaryCards = async (filters: any) => {
  try {
    const params = {};
    if (filters.dateFrom) params['from'] = dayjs(filters.dateFrom).format('YYYY-MM-DD');
    if (filters.dateTo)   params['to']   = dayjs(filters.dateTo).format('YYYY-MM-DD');
    const response = await api.get('/accounting/manual-receipts/summary', { params });
    return response.data;
  } catch (error) {
    console.error('Failed to fetch summary:', error);
    return {
      totalMonth: 0,
      totalToday: 0,
      byMode: {}
    };
  }
};

export const recordManualReceipt = async (data: any) => {
  try {
    const response = await api.post('/accounting/manual-receipts', data);
    return response.data;
  } catch (error) {
    console.error('Failed to record manual receipt:', error);
    throw error;
  }
};

export const reverseReceipt = async (receiptId: string, reason: string) => {
  try {
    const response = await api.post(`/accounting/manual-receipts/${receiptId}/reverse`, { reason });
    return response.data;
  } catch (error) {
    console.error('Reverse failed:', error);
    throw error;
  }
};

export const printVoucher = (receiptId: string) => {
  window.open(`/api/accounting/manual-receipts/${receiptId}/print`, '_blank');
};

export const downloadPDF = async (receiptId: string) => {
  try {
    const response = await api.get(`/accounting/manual-receipts/${receiptId}/pdf`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `manual-receipt-${receiptId}.pdf`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (error) {
    console.error('PDF download failed:', error);
    alert('Failed to download PDF');
  }
};
// AR Aging (dynamic)
export const getARAgingCustomers = (params: {
  search?: string;
  bucket?: string;
  sort_by?: string;
  sort_order?: string;
  min_outstanding?: number;
  as_of_date?: string;
} = {}) => api.get('/ar/aging/customers', { params }).then(res => res.data);

export const getARAgingCustomerInvoices = (clientId: string | number, asOfDate?: string) =>
  api.get(`/ar/aging/customers/${clientId}/invoices`, { params: { as_of_date: asOfDate } }).then(res => res.data);
// Fetch AP ledger entries for a supplier (for SupplierLedger)
export const getSupplierLedger = (supplierId: string | number, params: {from_date?: string, to_date?: string } = {}) =>
  api.get(`/ap/suppliers/${supplierId}/ledger`, { params });
// Fetch banks for a specific invoice (from correct bank_master)
export const getBanksForInvoice = (invoiceId: string | number) => api.get(`/ap/invoices/${invoiceId}/banks`);
// frontend/src/lib/api.ts
import axios, { AxiosError, AxiosResponse } from 'axios';

// Use relative paths to leverage Vite proxy in dev mode
// In production, ensure backend is on same domain or configure VITE_API_URL
const getBaseURL = (): string => {
  // If VITE_API_URL is explicitly set (e.g., in production), use it
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  // In dev mode, use relative path which will be proxied by Vite
  // In production, backend should be on same domain
  return '/api/v1';
};

const api = axios.create({
  baseURL: getBaseURL(),
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: false,
});

// Request interceptor - add auth token and fiscal_period_id
api.interceptors.request.use(
  (config) => {
    const token =
      localStorage.getItem('jwt') ||
      localStorage.getItem('token') ||
      localStorage.getItem('access_token');

    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }

    // EXISTING fiscal_period_id LOGIC
    const skipFiscalPeriodEndpoints = [
      '/fiscal-period/create',
      '/fiscal-period/switch',
      '/fiscal-period/list',
      '/fiscal-period/current',
      '/fiscal-period/settings',
      '/fiscal-period/close',
      '/fiscal-period/reopen',
    ];

    const isManagementEndpoint =
      skipFiscalPeriodEndpoints.some((ep) =>
        config.url?.includes(ep)
      );

    if (!isManagementEndpoint && config.url) {
      const requestedFiscalPeriodId =
        (config.params && 'fiscal_period_id' in config.params)
          ? Number((config.params as any).fiscal_period_id)
          : Number(localStorage.getItem('current_fiscal_period_id'));

      if (
        Number.isFinite(requestedFiscalPeriodId) &&
        requestedFiscalPeriodId > 0
      ) {
        const url = new URL(config.url, window.location.origin);

        url.searchParams.delete('fiscal_period_id');
        config.url = url.pathname + url.search;

        config.params = {
          ...(config.params ?? {}),
          fiscal_period_id: requestedFiscalPeriodId,
        };
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor - handle auth & errors
api.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error: AxiosError<any>) => {
    const status = error.response?.status;
    // const errData = error.response?.data; // removed unused variable

    if (status === 401) {
      localStorage.removeItem('jwt');
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      setTimeout(() => {
        window.location.href = '/login';
      }, 1000);
    }

    return Promise.reject(error);
  }
);

// ─── AP-specific helpers (used in SupplierDetail & SupplierPayments) ────────

export const getSuppliers = () => api.get('/ap/suppliers');

export const getSupplierDetail = (id: string) => api.get(`/ap/suppliers/${id}`);

export const getPayableInvoices = () => api.get('/ap/payables/purchase-bills');

export const getPaymentModes = () => api.get('/payment-modes').then(res => res.data);

// AR (Accounts Receivable) helpers
export const getCustomerDetail = (id: string) => api.get(`/ar/customers/${id}`).then(res => res.data);

export const createPaymentFromWaiting = async (waitingId: string | number, bankId?: number | null) => {
  // If a bankId is provided, update the invoice bank first (backend expects bank_id as query param)
  if (bankId !== undefined && bankId !== null) {
    await api.patch(`/ap/payables/invoices/${waitingId}/bank?bank_id=${bankId}`);
  }
  // Backend create_payment expects waiting_id as a query parameter
  return api.post(`/ap/payments?waiting_id=${Number(waitingId)}`);
};

export const generateSlip = (paymentId: number) =>
  api.post(`/ap/payments/${paymentId}/generate-slip`);

export const checkSlipStatus = (paymentId: number) =>
  api.get(`/ap/payments/${paymentId}/slip/status`);

export const regenerateSlip = (paymentId: number) =>
  api.post(`/ap/payments/${paymentId}/slip/regenerate`);

export const downloadSlip = (paymentId: number) =>
  api.get(`/ap/payments/${paymentId}/slip`, { responseType: 'blob' });

export const uploadSwiftFile = (paymentId: number, file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post(`/ap/payments/${paymentId}/upload-swift`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const getAllSupplierPayments = () => api.get('/ap/supplier-payments');

export const getSupplierPaymentDetails = (
  paymentId: number,
) => api.get(`/ap/supplier-payments/${paymentId}`);

export default api;