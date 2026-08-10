// src/modules/accounting/expenses/services/agent-invoice.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { AgentInvoiceRepository } from '../repositories/agent-invoice.repository';

@Injectable()
export class AgentInvoiceService {
  constructor(private readonly agentInvoiceRepository: AgentInvoiceRepository) {}

  async getInvoices() {
    const rows = await this.agentInvoiceRepository.findAgentInvoices();
    return rows.map((row) => ({
      payment_waiting_id: row.payment_waiting_id,
      against_type: row.against_type,
      amount_need_to_pay: row.amount_need_to_pay,
      company_key: row.company_key,
      invoice_date: row.invoice_date,
      invoice_number: row.invoice_number,
      invoice_amount: row.invoice_amount ?? row.total_amount,
      order_for: row.order_for,
      agent_name: row.agent_name,
      agent_key: row.forwarding_agent_key,
      supplier_name: row.supplier_name,
      transaction_type: row.transaction_type,
      partial_paid_amount: row.partial_paid_amount,
      remark: row.remark,
      status: row.status,
      total_amount: row.total_amount,
      payment_status: row.payment_status,
      bank_key: row.bank_key,
      bank_name: row.bank_name,
      forwarding_agent_key: row.forwarding_agent_key,
      tax_amount: row.tax_amount,
      currency_key: row.currency_key,
      currency_code: row.currency_code,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  }

  async getInvoiceDetail(paymentWaitingId: number) {
    const invoice = await this.agentInvoiceRepository.findAgentInvoiceRaw(paymentWaitingId);
    if (!invoice) {
      throw new NotFoundException('Agent invoice not found');
    }

    let commercialInvoice: any = null;
    let commercialInvoiceItems: any[] = [];

    if (invoice.invoice_number) {
      commercialInvoice = await this.agentInvoiceRepository.findCommercialInvoiceByNumber(
        invoice.invoice_number,
      );
      if (commercialInvoice) {
        commercialInvoiceItems = await this.agentInvoiceRepository.findCommercialInvoiceItems(
          commercialInvoice.commercial_invoice_key,
        );
      }
    }

    return {
      payment_waiting: {
        payment_waiting_id: invoice.payment_waiting_id,
        against_type: invoice.against_type,
        amount_need_to_pay: invoice.amount_need_to_pay,
        company_key: invoice.company_key,
        invoice_date: invoice.invoice_date,
        invoice_number: invoice.invoice_number,
        order_for: invoice.order_for,
        agent_name: invoice.agent_name,
        agent_key: invoice.forwarding_agent_key,
        transaction_type: invoice.transaction_type,
        remark: invoice.remark,
        status: invoice.status,
        payment_status: invoice.payment_status,
        bank_key: invoice.bank_key,
        bank_name: invoice.bank_name,
        forwarding_agent_key: invoice.forwarding_agent_key,
        total_amount: invoice.total_amount,
        tax_amount: invoice.tax_amount,
        currency_key: invoice.currency_key,
        currency_code: invoice.currency_code,
        created_at: invoice.created_at,
        updated_at: invoice.updated_at,
      },
      forwarding_agent_invoice: {
        agent_key: invoice.forwarding_agent_key,
        agent_name: invoice.agent_name,
        transaction_type: invoice.transaction_type,
        currency_code: invoice.currency_code,
      },
      commercial_invoice: commercialInvoice,
      commercial_invoice_items: commercialInvoiceItems,
    };
  }
}