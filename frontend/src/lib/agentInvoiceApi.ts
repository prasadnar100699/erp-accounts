// frontend/src/lib/agentInvoiceApi.ts
import api from './api';

export interface AgentInvoice {
    payment_waiting_id: number;
    against_type: string;
    amount_need_to_pay: string;
    company_key: number;
    invoice_date: string;
    invoice_number: string;
    order_for?: string;
    partial_paid_amount?: string;
    remark?: string;
    status: string;
    total_amount: string;
    payment_status: string;
    forwarding_agent_key: number;
    tax_amount?: string;
    currency_key: number;
    created_at: string;
    updated_at?: string;
    bank_key?: number | null;
    bank_name?: string | null;
}

export interface AgentInvoiceDetail {
    payment_waiting: any;
    forwarding_agent_invoice?: any;
    commercial_invoice?: any;
    commercial_invoice_items: any[];
}

// ==================== LIST ====================
export const getAgentInvoices = async () => {
    const { data } = await api.get<AgentInvoice[]>('/agent-invoices');
    return data;
};

// ==================== DETAIL ====================
export const getAgentInvoiceDetail = async (payment_waiting_id: number) => {
    const { data } = await api.get<AgentInvoiceDetail>(`/agent-invoices/${payment_waiting_id}`);
    return data;
};

export default {
    getAgentInvoices,
    getAgentInvoiceDetail,
};