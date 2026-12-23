
import { Injectable, NotFoundException } from '@nestjs/common';
import { AgentInvoiceRepository } from '../repositories/agent-invoice.repository';
import { ApSyncRepository } from '../../sync/repositories/ap-sync.repository';
import { BankConfigurationService } from '../../bank/services/bank-configuration.service';

@Injectable()
export class AgentInvoiceService {
  constructor(
    private readonly agentInvoiceRepository: AgentInvoiceRepository,
    private readonly apSyncRepository: ApSyncRepository,
    private readonly bankConfigurationService: BankConfigurationService,
  ) {}

  /**
   * Resolve the selected payment-waiting bank using the same
   * bank configuration service used by AP.
   *
   * payment_waiting_list.bank_key is resolved to bank_details first.
   * The bank_details.bank_key is then passed to BankConfigurationService.
   */
  private async resolveBankConfiguration(row: any) {
    const bankMasterKey = Number(row.bank_master_key);

    if (!bankMasterKey || bankMasterKey <= 0) {
      return {
        bank_name: row.bank_name ?? null,
        bank_details_key: row.company_bank_details_key ?? null,
        bank_master_key: row.bank_master_key ?? null,
        ledger_account_id: null,
        ledger_name: null,
        ledger_code: null,
        bank_mapping_exists: false,
        slip_template_exists: false,
        ap_ready: false,
        configuration_errors: [
          'Selected company bank could not be resolved from bank_details',
        ],
      };
    }

    try {
      const config =
        await this.bankConfigurationService.getBankConfiguration(
          bankMasterKey,
        );

      return {
        bank_name: config.bankName ?? row.bank_name ?? null,
        bank_details_key:
          row.company_bank_details_key ??
          config.bankDetailsKey ??
          null,
        bank_master_key: bankMasterKey,

        // This is the COA account ID, not bank_details_key or bank_key.
        ledger_account_id: config.ledgerAccountId ?? null,
        ledger_name: config.ledgerName ?? null,
        ledger_code: config.ledgerCode ?? null,

        bank_mapping_exists: config.hasLedgerMapping ?? false,
        slip_template_exists: config.hasSlipTemplate ?? false,
        ap_ready: config.apReady ?? false,
        configuration_errors: config.configurationErrors ?? [],
      };
    } catch {
      return {
        bank_name: row.bank_name ?? null,
        bank_details_key: row.company_bank_details_key ?? null,
        bank_master_key: bankMasterKey,
        ledger_account_id: null,
        ledger_name: null,
        ledger_code: null,
        bank_mapping_exists: false,
        slip_template_exists: false,
        ap_ready: false,
        configuration_errors: [
          'Unable to load company bank configuration',
        ],
      };
    }
  }

  async getInvoices() {
    const rows =
      await this.agentInvoiceRepository.findAgentInvoices();

    return Promise.all(
      rows.map(async (row) => {
        const companyKey = Number(row.company_key) || 0;

        const invoiceState = await this.apSyncRepository.findInvoiceState(Number(row.payment_waiting_id));
        const amountForeign = Number(row.total_amount ?? row.amount_need_to_pay ?? 0);
        const outstandingForeign = Number(invoiceState?.outstanding_amount ?? row.amount_need_to_pay ?? 0);

        let localCurrency: string | null = null;

        try {
          localCurrency =
            await this.apSyncRepository.getCompanyLocalCurrency(
              companyKey || undefined,
            );
        } catch {
          localCurrency = null;
        }

        const currencyCode = (
          row.currency_code ||
          localCurrency ||
          ''
        )
          .toString()
          .trim()
          .toUpperCase() || null;

        const normalizedLocalCurrency = (
          localCurrency || ''
        )
          .toString()
          .trim()
          .toUpperCase();

        let invoiceFxRate: number | null = null;
        let fxRateMissing = false;

        if (currencyCode && normalizedLocalCurrency) {
          if (currencyCode === normalizedLocalCurrency) {
            invoiceFxRate = 1;
          } else {
            invoiceFxRate =
              await this.apSyncRepository.getInvoiceFxRate(
                currencyCode,
                row.invoice_date,
                companyKey || undefined,
              );

            fxRateMissing = invoiceFxRate == null;
          }
        } else if (currencyCode && !normalizedLocalCurrency) {
          fxRateMissing = true;
        }

        const amountLocal =
          invoiceFxRate != null
            ? Math.round(
                amountForeign * Number(invoiceFxRate) * 100,
              ) / 100
            : null;

        const outstandingLocal =
          invoiceFxRate != null
            ? Math.round(
                outstandingForeign *
                  Number(invoiceFxRate) *
                  100,
              ) / 100
            : null;

        const bankConfiguration =
          await this.resolveBankConfiguration(row);

        return {
          payment_waiting_id: row.payment_waiting_id,
          against_type: row.against_type,

          amount_need_to_pay: outstandingForeign,
          outstanding_amount: outstandingForeign,
          amount_need_to_pay_local: outstandingLocal,

          company_key: row.company_key,
          invoice_date: row.invoice_date,
          invoice_number: row.invoice_number,

          invoice_amount:
            row.invoice_amount ?? row.total_amount,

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

          // Keep the selected payment-waiting bank reference.
          bank_key: row.bank_key,

          // Resolved company bank and COA mapping.
          bank_name: bankConfiguration.bank_name,
          bank_details_key: bankConfiguration.bank_details_key,
          bank_master_key: bankConfiguration.bank_master_key,
          ledger_account_id: bankConfiguration.ledger_account_id,
          ledger_name: bankConfiguration.ledger_name,
          ledger_code: bankConfiguration.ledger_code,
          bank_mapping_exists:
            bankConfiguration.bank_mapping_exists,
          slip_template_exists:
            bankConfiguration.slip_template_exists,
          ap_ready: bankConfiguration.ap_ready,
          configuration_errors:
            bankConfiguration.configuration_errors,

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
      await this.agentInvoiceRepository.findAgentInvoiceRaw(
        paymentWaitingId,
      );

    if (!invoice) {
      throw new NotFoundException('Agent invoice not found');
    }

    const companyId = Number(invoice.company_key) || 1;

    const amountForeign = Number(
      invoice.total_amount ?? invoice.amount_need_to_pay ?? 0,
    );

    const localCurrency =
      await this.apSyncRepository.getCompanyLocalCurrency(companyId);

    const currencyCode = (
      invoice.currency_code ||
      localCurrency ||
      ''
    )
      .toString()
      .trim()
      .toUpperCase();

    const invoiceFxRate =
      await this.apSyncRepository.getInvoiceFxRate(
        currencyCode || localCurrency,
        invoice.invoice_date,
        companyId,
      );

    const fx =
      invoiceFxRate != null
        ? Number(invoiceFxRate)
        : null;

    const fxRateMissing =
      fx == null &&
      currencyCode !== (localCurrency || '').toUpperCase();

    const amountLocal =
      fx != null
        ? Math.round(amountForeign * fx * 100) / 100
        : null;

    const outstandingForeign = Number(
      invoice.amount_need_to_pay ?? 0,
    );

    const outstandingLocal =
      fx != null
        ? Math.round(outstandingForeign * fx * 100) / 100
        : null;

    const bankConfiguration =
      await this.resolveBankConfiguration(invoice);

    // Commercial invoice and line items.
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
        bank_name: bankConfiguration.bank_name,
        bank_details_key: bankConfiguration.bank_details_key,
        bank_master_key: bankConfiguration.bank_master_key,

        ledger_account_id: bankConfiguration.ledger_account_id,
        ledger_name: bankConfiguration.ledger_name,
        ledger_code: bankConfiguration.ledger_code,

        bank_mapping_exists:
          bankConfiguration.bank_mapping_exists,
        slip_template_exists:
          bankConfiguration.slip_template_exists,
        ap_ready: bankConfiguration.ap_ready,
        configuration_errors:
          bankConfiguration.configuration_errors,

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
        shipment_details_key:
          invoice.fap_shipment_details_key ?? null,
        supplier_keys: invoice.fap_supplier_keys ?? null,
      },

      commercial_invoice: ci
        ? {
            commercial_invoice_number:
              ci.commercial_invoice_number ??
              ci.invoice_number,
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
