// Fetch AP ledger entries for a supplier (for SupplierLedger)
export const getSupplierLedger = (supplierId: string | number, params: { company_key?: string, from_date?: string, to_date?: string } = {}) =>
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
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8282/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: false,
});

// Request interceptor - add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('jwt') || localStorage.getItem('token');
    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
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

export default api;