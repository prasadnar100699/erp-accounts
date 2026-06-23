// frontend/src/types/agentInvoice.types.ts

export type AgentInvoiceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

// ── List item (returned by GET /api/v1/agent-invoices) ──────────────────────

export interface AgentInvoice {
  payment_waiting_id: string;
  invoice_no: string;
  invoice_date: string;          // ISO date string
  amount: number;
  outstanding: number;
  currency: string;              // e.g. "USD", "EUR"
  status: AgentInvoiceStatus;
  payment_status: PaymentStatus;
  order_for: string;
  remark: string | null;
}

export interface AgentInvoiceListResponse {
  data: AgentInvoice[];
  total?: number;
  page?: number;
  page_size?: number;
}

// ── Detail types (returned by GET /api/v1/agent-invoices/{payment_waiting_id}) ─

export interface PaymentWaiting {
  payment_waiting_id: string;
  invoice_number: string;
  invoice_date: string;
  amount: number;
  status: AgentInvoiceStatus;
  payment_status: PaymentStatus;
  remark: string | null;
}

export interface ForwardingAgentInvoice {
  description: string;
  type: string;
  payment_date: string | null;
  shipment_details_key: string;
  supplier_keys: string[];
}

export interface CommercialInvoiceItem {
  product_key: string;
  qty: number;
  unit_price: number;
  amount: number;
  tax_percent: number;
  net_amount: number;
  expiry_date: string | null;
  manufacture_date: string | null;
}

export interface CommercialInvoice {
  commercial_invoice_number: string;
  invoice_date: string;
  supplier_key: string;
  gross_amount: number;
  shipment_status: string;
  cartons: number;
  pallets: number;
  weight: number;
  volume: number;
  items: CommercialInvoiceItem[];
}

export interface AgentInvoiceDetails {
  payment_waiting: PaymentWaiting;
  forwarding_agent_invoice: ForwardingAgentInvoice;
  commercial_invoice: CommercialInvoice;
}

export interface AgentInvoiceDetailsResponse {
  data: AgentInvoiceDetails;
}