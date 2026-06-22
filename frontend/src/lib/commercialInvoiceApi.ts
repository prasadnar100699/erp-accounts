// src/lib/commercialInvoiceApi.ts
import api from "./api";

export async function fetchCommercialInvoices() {
  const res = await api.get("/commercial-invoices");
  return res.data;
}
