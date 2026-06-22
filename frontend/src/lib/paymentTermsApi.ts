// src/lib/paymentTermsApi.ts
import api from "./api";

export async function fetchPaymentTermsForInvoice(invoiceId: string) {
  const res = await api.get(`/invoices/${invoiceId}/payment-terms`);
  return res.data;
}
