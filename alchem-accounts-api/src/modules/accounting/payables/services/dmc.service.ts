// src/modules/accounting/payables/services/dmc.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DmcRepository } from '../repositories/dmc.repository';

const toNumberOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

@Injectable()
export class DmcService {
  constructor(
    private readonly repo: DmcRepository,
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
  ) {}

  async getList(companyKey?: number) {
    const rows = await this.repo.findDmcs(companyKey);
    return this.mapRows(rows);
  }

  async getDetail(dmcId: number) {
    const header = await this.repo.findById(dmcId);
    if (!header) {
      throw new NotFoundException(`DMC ${dmcId} not found`);
    }
    const details = await this.repo.findDetails(dmcId);
    return {
      ...this.mapSingle(header),
      lines: details.map((d) => ({
        dmctaxDetailId: Number(d.dmctax_detail_id),
        amount: d.amount != null ? Number(d.amount) : null,
        companyKey: toNumberOrNull(d.company_key),
        dmcTaxId: toNumberOrNull(d.dmc_tax_id),
        userId: toNumberOrNull(d.user_id),
        dmcId: Number(d.dmc_id),
        reimbursable: !!d.reimbursable,
      })),
    };
  }

  private mapRows(rows: any[]) {
    return rows.map((row) => this.mapSingle(row));
  }

  private mapSingle(row: any) {
    return {
      dmcId: Number(row.dmcid),
      dmcNumber: row.dmc_number ?? row.dmcnumber ?? null,
      dmcDate: row.dmc_date,
      entryDate: row.entry_date,
      chequeDate: row.cheque_date,
      chequeNumber: row.cheque_number,
      companyKey: toNumberOrNull(row.company_key),
      invoiceKey: toNumberOrNull(row.invoice_key),
      modeOfPayment: row.mode_of_payment,
      totalAmount: row.total_amount != null ? Number(row.total_amount) : null,
      userId: toNumberOrNull(row.user_id),
      voucherNumber: row.voucher_number,
      bankKey: toNumberOrNull(row.bank_key),
      paymentPurpose: row.payment_purpose,
      supplementDmcAmount:
        row.supplement_dmc_amount != null
          ? Number(row.supplement_dmc_amount)
          : null,
      globalReimbursable: !!row.global_reimbursable,
      amountReturnDate: row.amount_return_date,
      bankReturn: toNumberOrNull(row.bank_return),

      // calculated
      reimbursableAmount:
        row.reimbursable_amount != null
          ? Number(row.reimbursable_amount)
          : 0,
      reimbursementStatus: row.reimbursement_status ?? 'No Reimbursable',
    };
  }
}