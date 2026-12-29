// src/modules/accounting/fx/services/fx-invoice.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { FxInvoiceRepository } from '../repositories/fx-invoice.repository';
import { FxInvoiceListResult, FxInvoiceRow } from '../interfaces/fx-invoice.interface';

const LOCAL_CURRENCY = (process.env.FX_API_BASE || 'BIF').toUpperCase();

@Injectable()
export class FxInvoiceService {
  constructor(private readonly fxInvoiceRepository: FxInvoiceRepository) {}

  async getInvoices(module: string, companyKey: number, skip = 0, limit = 20): Promise<FxInvoiceListResult> {
    const normalizedModule = module.toUpperCase();

    if (normalizedModule === 'AP') {
      return this.getApInvoices(skip, limit, companyKey);
    }
    if (normalizedModule === 'AR') {
      return this.getArInvoices(skip, limit, companyKey);
    }

    throw new BadRequestException('Invalid module. Use AP or AR');
  }

  private async getApInvoices(skip: number, limit: number, companyKey: number): Promise<FxInvoiceListResult> {
    const total = await this.fxInvoiceRepository.countApInvoiceState(companyKey);
    const rows = await this.fxInvoiceRepository.findApInvoiceStateRows(skip, limit, companyKey);

    const data: FxInvoiceRow[] = [];

    for (const row of rows) {
      const supplierName = await this.fxInvoiceRepository.findSupplierName(row.supplier_key);

      const totalAmount = Number(row.total_amount ?? 0);
      const outstandingAmount = Number(row.outstanding_amount ?? 0);
      const paidAmount = totalAmount - outstandingAmount;

      let invoiceStatus: string;
      if (outstandingAmount <= 0) {
        invoiceStatus = 'PAID';
      } else if (paidAmount > 0) {
        invoiceStatus = 'PARTIAL';
      } else {
        invoiceStatus = 'OPEN';
      }

      let rateStatus: FxInvoiceRow['rate_completeness'];
      if (row.currency_code === LOCAL_CURRENCY) {
        rateStatus = 'LOCAL_CURRENCY';
      } else if (row.invoice_fx_rate) {
        rateStatus = 'COMPLETE';
      } else {
        rateStatus = 'MISSING_INVOICE';
      }

      data.push({
        invoice_id: row.source_invoice_id,
        invoice_no: row.invoice_number,
        supplier_name: supplierName,
        currency: row.currency_code,
        invoice_date: row.invoice_date,
        payment_date: row.payment_date,
        invoice_amount: totalAmount,
        paid_amount: paidAmount,
        outstanding_amount: outstandingAmount,
        invoice_fx_rate:
          row.currency_code === LOCAL_CURRENCY
            ? 1.0
            : row.invoice_fx_rate
              ? Number(row.invoice_fx_rate)
              : null,
        payment_fx_rate:
          row.currency_code === LOCAL_CURRENCY
            ? 1.0
            : row.payment_fx_rate
              ? Number(row.payment_fx_rate)
              : null,
        rate_completeness: rateStatus,
        status: invoiceStatus,
      });
    }

    return { module: 'AP', local_currency: LOCAL_CURRENCY, total, data };
  }

  private async getArInvoices(skip: number, limit: number, companyKey: number): Promise<FxInvoiceListResult> {
    const total = await this.fxInvoiceRepository.countArInvoiceState(companyKey);
    const rows = await this.fxInvoiceRepository.findArInvoiceStateRows(skip, limit, companyKey);

    const data: FxInvoiceRow[] = [];

    for (const row of rows) {
      const clientName = await this.fxInvoiceRepository.findClientName(row.client_id);
      const payment = await this.fxInvoiceRepository.findLatestReceiptForInvoice(row.source_invoice_id, companyKey);

      const invoiceAmount = Number(row.invoice_amount ?? 0);
      const receivedAmount = Number(row.received_amount ?? 0);
      const outstandingAmount = Number(row.outstanding_amount ?? 0);

      let invoiceStatus: string;
      if (outstandingAmount === 0) {
        invoiceStatus = 'PAID';
      } else if (receivedAmount > 0) {
        invoiceStatus = 'PARTIAL';
      } else {
        invoiceStatus = 'OPEN';
      }

      let rateStatus: FxInvoiceRow['rate_completeness'];
      if (row.currency_code === LOCAL_CURRENCY) {
        rateStatus = 'LOCAL_CURRENCY';
      } else if (row.exchange_rate != null) {
        rateStatus = 'COMPLETE';
      } else {
        rateStatus = 'MISSING_INVOICE';
      }

      data.push({
        invoice_id: row.source_invoice_id,
        invoice_no: row.invoice_no,
        supplier_name: clientName,
        currency: row.currency_code,
        invoice_date: row.invoice_date,
        payment_date: payment?.payment_date ?? null,
        invoice_amount: invoiceAmount,
        paid_amount: receivedAmount,
        outstanding_amount: outstandingAmount,
        invoice_fx_rate: row.currency_code === LOCAL_CURRENCY ? 1 : Number(row.exchange_rate ?? 0),
        payment_fx_rate:
          row.currency_code === LOCAL_CURRENCY
            ? 1
            : payment?.payment_rate
              ? Number(payment.payment_rate)
              : null,
        rate_completeness: rateStatus,
        status: invoiceStatus,
      });
    }

    return { module: 'AR', local_currency: LOCAL_CURRENCY, total, data };
  }
}
