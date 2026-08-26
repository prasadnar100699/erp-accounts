import api from './api';

export interface SalesCreditNote {
  credit_note_id: number;
  credit_note_no: string | null;
  credit_note_date: string | null;
  invoice_date: string | null;
  sales_invoice_id: number | null;
  sales_invoice_no: string | null;
  client_id: number | null;
  client_name: string | null;
  total_amount: string | number | null;
  tax_amount: string | number | null;
  discount_amount: string | number | null;
  final_amount: string | number | null;
  approval_status: string | null;
  reason: string | null;
  return_reason: string | null;
  note: string | null;
  warehouse_id: number | null;
  company_key: number | null;
}

export interface SalesCreditNoteLine {
  credit_note_detail_id: number;
  product_id: number | null;
  batch_name: string | null;
  quantity: number | null;
  invoice_quantity: number | null;
  available_quantity: number | null;
  price_type: string | null;
  product_rate: string | number | null;
  discount: string | number | null;
  tax_percentage: string | number | null;
  remark: string | null;
  line_total: string;
}

export interface SalesCreditNoteDetail extends SalesCreditNote {
  lines: SalesCreditNoteLine[];
}

export interface SalesCreditNoteFilters {
  search?: string;
  companyKey?: number;
  fromDate?: string;
  toDate?: string;
}

export async function getSalesCreditNotes(
  filters?: SalesCreditNoteFilters,
): Promise<SalesCreditNote[]> {
  const res = await api.get('/sales-credit-notes', { params: filters });
  return res.data;
}

export async function getSalesCreditNoteDetail(
  id: number,
): Promise<SalesCreditNoteDetail> {
  const res = await api.get(`/sales-credit-notes/${id}`);
  return res.data;
}