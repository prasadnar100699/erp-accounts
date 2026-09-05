// agent-invoice.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { AgentInvoiceRepository } from '../repositories/agent-invoice.repository';
import { ApSyncRepository } from '../../sync/repositories/ap-sync.repository';

@Injectable()
export class AgentInvoiceService {
  constructor(
    private readonly agentInvoiceRepository: AgentInvoiceRepository,
    private readonly apSyncRepository: ApSyncRepository,
  ) {}

  async getInvoices() {
    // unchanged — see previous message
    const rows = await this.agentInvoiceRepository.findAgentInvoices();

    return Promise.all(
      rows.map(async (row) => {
        const companyKey = Number(row.company_key) || 0;
        const amountForeign = Number(row.total_amount ?? row.amount_need_to_pay ?? 0);

        let localCurrency: string | null = null;
        try {
          localCurrency = await this.apSyncRepository.getCompanyLocalCurrency(
            companyKey || undefined,
          );
        } catch {
          localCurrency = null;
        }

        const currencyCode = (row.currency_code || localCurrency || '')
          .toString()
          .trim()
          .toUpperCase() || null;

        let invoiceFxRate: number | null = null;
        let fxRateMissing = false;

        if (currencyCode && localCurrency) {
          if (currencyCode === localCurrency) {
            invoiceFxRate = 1;
          } else {
            invoiceFxRate = await this.apSyncRepository.getInvoiceFxRate(
              currencyCode,
              row.invoice_date,
              companyKey || undefined,
            );
            fxRateMissing = invoiceFxRate == null;
          }
        } else if (currencyCode && !localCurrency) {
          fxRateMissing = true;
        }

        const amountLocal =
          invoiceFxRate != null
            ? Math.round(amountForeign * Number(invoiceFxRate) * 100) / 100
            : null;

        const outstandingForeign = Number(row.amount_need_to_pay ?? 0);
        const outstandingLocal =
          invoiceFxRate != null
            ? Math.round(outstandingForeign * Number(invoiceFxRate) * 100) / 100
            : null;

        return {
          payment_waiting_id: row.payment_waiting_id,
          against_type: row.against_type,
          amount_need_to_pay: row.amount_need_to_pay,
          amount_need_to_pay_local: outstandingLocal,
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
          total_amount_local: amountLocal,
          payment_status: row.payment_status,
          bank_key: row.bank_key,
          bank_name: row.bank_name,
          forwarding_agent_key: row.forwarding_agent_key,
          tax_amount: row.tax_amount,
          currency_key: row.currency_key,
          currency_code: currencyCode,
          local_currency: localCurrency,
          invoice_fx_rate: invoiceFxRate,
          fx_rate_missing: fxRateMissing,
          created_at: row.created_at,
          updated_at: row.updated_at,
        };
      }),
    );
  }

  async getInvoiceDetail(paymentWaitingId: number) {
    const invoice =
      await this.agentInvoiceRepository.findAgentInvoiceRaw(paymentWaitingId);
    if (!invoice) {
      throw new NotFoundException('Agent invoice not found');
    }

    const companyId = Number(invoice.company_key) || 1;
    const amountForeign = Number(
      invoice.total_amount ?? invoice.amount_need_to_pay ?? 0,
    );

    const localCurrency =
      await this.apSyncRepository.getCompanyLocalCurrency(companyId);

    const currencyCode = (invoice.currency_code || localCurrency || '')
      .toString()
      .trim()
      .toUpperCase();

    const invoiceFxRate = await this.apSyncRepository.getInvoiceFxRate(
      currencyCode || localCurrency,
      invoice.invoice_date,
      companyId,
    );

    const fx = invoiceFxRate != null ? Number(invoiceFxRate) : null;
    const fxRateMissing =
      fx == null && currencyCode !== (localCurrency || '').toUpperCase();
    const amountLocal =
      fx != null ? Math.round(amountForeign * fx * 100) / 100 : null;

    const outstandingForeign = Number(invoice.amount_need_to_pay ?? 0);
    const outstandingLocal =
      fx != null ? Math.round(outstandingForeign * fx * 100) / 100 : null;

    // ── Commercial invoice + line items ──────────────────────────────────
    const ci = invoice.invoice_number
      ? await this.agentInvoiceRepository.findCommercialInvoiceByNumber(
          invoice.invoice_number,
        )
      : null;

    const items = ci?.commercial_invoice_key
      ? await this.agentInvoiceRepository.findCommercialInvoiceItems(
          ci.commercial_invoice_key,
        )
      : [];

    return {
      payment_waiting: {
        payment_waiting_id: invoice.payment_waiting_id,
        invoice_number: invoice.invoice_number,
        invoice_date: invoice.invoice_date,
        status: invoice.status,
        payment_status: invoice.payment_status,
        against_type: invoice.against_type,
        order_for: invoice.order_for,
        remark: invoice.remark,
        total_amount: invoice.total_amount,
        total_amount_local: amountLocal,
        amount_need_to_pay: invoice.amount_need_to_pay,
        amount_need_to_pay_local: outstandingLocal,
        partial_paid_amount: invoice.partial_paid_amount,
        bank_key: invoice.bank_key,
        bank_name: invoice.bank_name,
        currency_code: currencyCode || null,
        local_currency: localCurrency,
        invoice_fx_rate: fx,
        fx_rate_missing: fxRateMissing,
      },
      forwarding_agent_invoice: {
        agent_key: invoice.forwarding_agent_key,
        agent_name: invoice.agent_name,
        transaction_type: invoice.transaction_type,
        currency_code: currencyCode || null,
        description: invoice.fap_description ?? null,
        type: invoice.fap_type ?? null,
        payment_date: invoice.fap_payment_date ?? null,
        shipment_details_key: invoice.fap_shipment_details_key ?? null,
        supplier_keys: invoice.fap_supplier_keys ?? null,
      },
      commercial_invoice: ci
        ? {
            commercial_invoice_number:
              ci.commercial_invoice_number ?? ci.invoice_number,
            invoice_number: ci.invoice_number,
            invoice_date: ci.invoice_date,
            supplier_key: ci.supplier_key,
            gross_amount: ci.gross_amount,
            total_amount: ci.total_amount,
            shipment_status: ci.shipment_status,
            cartons: ci.cartons,
            pallets: ci.pallets,
            weight: ci.weight,
            volume: ci.volume,
          }
        : null,
      commercial_invoice_items: items,
      fx: {
        currency_code: currencyCode,
        local_currency: localCurrency,
        invoice_fx_rate: fx,
        fx_rate_missing: fxRateMissing,
        total_amount_foreign: amountForeign,
        total_amount_local: amountLocal,
      },
    };
  }
}