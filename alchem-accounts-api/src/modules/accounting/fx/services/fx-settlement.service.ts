import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';

export interface FxSettlementInput {
  transactionType: 'SUPPLIER' | 'AGENT';
  paymentId: number | string;
  invoiceId: number | string;
  partyId: number | string;
  partyName?: string | null;
  invoiceNumber?: string | null;
  invoiceDate?: Date | string | null;
  paymentReference?: string | null;
  transactionNumber?: string | null;
  proofPath?: string | null;
  swiftReference?: string | null;
  bankName?: string | null;
  rateSource?: string | null;
  companyKey: string | number;
  currency: string;
  localCurrency: string;
  foreignAmount: number;
  paymentRate: number;
  paymentDate: Date | string;
  fiscalPeriodId?: number | string | null;
  bankReference?: string | null;
  paymentMode?: string | null;
  bankId?: number | string | null;
  narration?: string | null;
  createdBy?: number | string | null;
}

export interface FxSettlementResult {
  invoiceForeignOutstanding: number;
  invoiceExchangeRate: number;
  carryingLocalAmount: number;
  paymentLocalAmount: number;
  realizedFxDifference: number;
  realizedFxGainAmount: number;
  realizedFxLossAmount: number;
  realizedFxType: 'GAIN' | 'LOSS' | 'NONE';
  outstandingForeignAmount: number;
  outstandingLocalBookValue: number;
  settlementId: number;
}

@Injectable()
export class FxSettlementService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private round(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  async settle(input: FxSettlementInput, queryRunner: QueryRunner): Promise<FxSettlementResult> {
    const companyKey = Number(input.companyKey);
    if (!Number.isSafeInteger(companyKey) || companyKey <= 0) throw new BadRequestException('Authenticated company is required for FX settlement.');
    const currency = input.currency.trim().toUpperCase();
    const localCurrency = input.localCurrency.trim().toUpperCase();
    if (!currency || !localCurrency) throw new BadRequestException('Invoice and local currencies are required.');
    if (input.partyId == null || String(input.partyId).trim() === '') throw new BadRequestException('Supplier or agent is required for FX settlement.');
    if (!(input.foreignAmount > 0) || !(input.paymentRate > 0)) {
      throw new BadRequestException('Foreign payment amount and payment exchange rate must be greater than zero.');
    }

    let rows = await queryRunner.manager.query(
      `SELECT * FROM ap_invoice_state WHERE source_invoice_id = ? AND company_key = ? LIMIT 1 FOR UPDATE`,
      [input.invoiceId, companyKey],
    );
    let state = rows?.[0];
    // AP waiting-list IDs and source invoice IDs are not guaranteed to be the
    // same for imported supplier invoices. Resolve the state by party + invoice
    // number before refusing a foreign settlement.
    if (!state && input.invoiceNumber && input.partyId) {
      rows = await queryRunner.manager.query(
        `SELECT * FROM ap_invoice_state WHERE invoice_number = ? AND supplier_key = ? AND company_key = ? ORDER BY id DESC LIMIT 1 FOR UPDATE`,
        [input.invoiceNumber, input.partyId, companyKey],
      );
      state = rows?.[0];
    }
    const resolvedInvoiceId = state?.source_invoice_id ?? input.invoiceId;
    if (!state && currency !== localCurrency) {
      throw new BadRequestException(`Foreign-currency invoice state not found for invoice ${input.invoiceNumber ?? input.invoiceId}. Cannot safely calculate realized FX.`);
    }

    const invoiceTotalForeign = Number(state?.total_amount ?? input.foreignAmount);
    let outstandingForeign = Number(state?.outstanding_amount ?? invoiceTotalForeign);

    // Recover old Agent Payment rows where the legacy voucher-creation code
    // incorrectly zeroed AP outstanding before the bank transfer was confirmed.
    // Prefer posted payment history when no new FX settlement history exists.
    if (state) {
      const settlementRows = await queryRunner.manager.query(
        `SELECT COUNT(*) AS settlement_count FROM foreign_currency_payment_details WHERE transaction_type = ? AND invoice_id = ? AND company_key = ?`,
        [input.transactionType, state.source_invoice_id, companyKey],
      );
      const settlementCount = Number(settlementRows?.[0]?.settlement_count ?? 0);
      if (settlementCount === 0 && outstandingForeign <= 0 && String(state.status ?? '').toUpperCase() !== 'PAID') {
        const paidRows = input.transactionType === 'AGENT'
          ? await queryRunner.manager.query(
              `SELECT COALESCE(SUM(amount), 0) AS paid_foreign FROM agent_payments WHERE payment_waiting_id = ? AND payment_status = 'PAID' AND is_posted = 1 AND id <> ? AND company_key = ?`,
              [state.source_invoice_id, input.paymentId, companyKey],
            )
          : await queryRunner.manager.query(
              `SELECT COALESCE(SUM(amount_need_to_pay), 0) AS paid_foreign FROM ap_payments WHERE source_payment_waiting_id = ? AND payment_status = 'PAID' AND is_deleted = 0 AND id <> ? AND company_key = ?`,
              [state.source_invoice_id, input.paymentId, companyKey],
            );
        const alreadyPaid = Number(paidRows?.[0]?.paid_foreign ?? 0);
        outstandingForeign = this.round(Math.max(0, invoiceTotalForeign - alreadyPaid));
      }
    }
    if (input.foreignAmount - outstandingForeign > 0.000001) {
      throw new BadRequestException(`Payment amount (${input.foreignAmount}) exceeds foreign-currency outstanding (${outstandingForeign}).`);
    }

    const invoiceRate = Number(state?.invoice_fx_rate ?? state?.exchange_rate ?? input.paymentRate);
    if (!(invoiceRate > 0)) throw new BadRequestException('A valid invoice booking exchange rate is required for FX settlement.');

    // book_value is the current local-currency carrying value after any approved
    // period-end revaluation. Allocate it proportionally across partial payments.
    const currentBookValue = Number(state?.book_value ?? 0);
    const originalBaseLocal = Number(state?.base_outstanding ?? 0) > 0
      ? Number(state.base_outstanding)
      : this.round(invoiceTotalForeign * invoiceRate);
    const baseOutstandingLocal = currentBookValue > 0
      ? currentBookValue
      : invoiceTotalForeign > 0
        ? this.round(originalBaseLocal * (outstandingForeign / invoiceTotalForeign))
        : 0;
    const carryingLocalAmount = outstandingForeign > 0
      ? this.round(baseOutstandingLocal * (input.foreignAmount / outstandingForeign))
      : 0;
    const paymentLocalAmount = this.round(input.foreignAmount * input.paymentRate);
    const difference = this.round(paymentLocalAmount - carryingLocalAmount);
    const gain = difference < 0 ? this.round(Math.abs(difference)) : 0;
    const loss = difference > 0 ? difference : 0;
    const fxType: 'GAIN' | 'LOSS' | 'NONE' = loss > 0 ? 'LOSS' : gain > 0 ? 'GAIN' : 'NONE';
    const nextOutstanding = this.round(Math.max(0, outstandingForeign - input.foreignAmount));
    const nextBookValue = this.round(Math.max(0, baseOutstandingLocal - carryingLocalAmount));

    const insert = await queryRunner.manager.query(
      `INSERT INTO foreign_currency_payment_details
       (transaction_type, payment_id, invoice_id, party_id, party_name, invoice_number, company_key,
        invoice_currency, local_currency, invoice_date, invoice_foreign_amount, invoice_exchange_rate, invoice_local_amount,
        payment_foreign_amount, payment_exchange_rate, payment_local_amount, carrying_local_amount,
        realized_fx_difference, realized_fx_type, realized_fx_gain_amount, realized_fx_loss_amount,
        outstanding_foreign_amount, outstanding_local_book_value, payment_date, fiscal_period_id,
        bank_reference, payment_reference, transaction_number, proof_path, swift_reference, bank_name, rate_source,
        payment_mode, bank_id, narration, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', NOW())`,
      [input.transactionType, input.paymentId, input.invoiceId, input.partyId, input.partyName ?? null,
       input.invoiceNumber ?? null, String(companyKey),
       currency, localCurrency, input.invoiceDate ?? state?.invoice_date ?? null, invoiceTotalForeign, invoiceRate, this.round(invoiceTotalForeign * invoiceRate),
       input.foreignAmount, input.paymentRate, paymentLocalAmount, carryingLocalAmount, difference, fxType,
       gain, loss, nextOutstanding, nextBookValue, input.paymentDate, input.fiscalPeriodId ?? null,
       input.bankReference ?? null, input.paymentReference ?? null, input.transactionNumber ?? null,
       input.proofPath ?? null, input.swiftReference ?? null, input.bankName ?? null, input.rateSource ?? null,
       input.paymentMode ?? null, input.bankId ?? null, input.narration ?? null, input.createdBy ?? null],
    );
    const settlementId = Number(insert.insertId);

    if (state) {
      await queryRunner.manager.query(
        `UPDATE ap_invoice_state
         SET outstanding_amount = ?, book_value = ?, realized_fx_total = COALESCE(realized_fx_total, 0) + ?,
             status = ?, is_closed = ?, payment_date = ?, payment_fx_rate = ?, updated_at = NOW()
         WHERE source_invoice_id = ? AND company_key = ?`,
        [nextOutstanding, nextBookValue, difference, nextOutstanding <= 0.000001 ? 'PAID' : 'PARTIALLY_PAID',
         nextOutstanding <= 0.000001 ? 'Y' : 'N', input.paymentDate, input.paymentRate, resolvedInvoiceId, companyKey],
      );
    }

    return {
      invoiceForeignOutstanding: outstandingForeign,
      invoiceExchangeRate: invoiceRate,
      carryingLocalAmount,
      paymentLocalAmount,
      realizedFxDifference: difference,
      realizedFxGainAmount: gain,
      realizedFxLossAmount: loss,
      realizedFxType: fxType,
      outstandingForeignAmount: nextOutstanding,
      outstandingLocalBookValue: nextBookValue,
      settlementId,
    };
  }

  async markPosted(settlementId: number, journalEntryId: number, queryRunner: QueryRunner): Promise<void> {
    await queryRunner.manager.query(
      `UPDATE foreign_currency_payment_details SET journal_entry_id = ?, status = 'POSTED', updated_at = NOW() WHERE id = ?`,
      [journalEntryId, settlementId],
    );
  }

  async report(filters: {
    fromDate?: string; toDate?: string; transactionType?: string; currency?: string;
    partyId?: string; companyKey: string; status?: string; invoiceNumber?: string;
  }) {
    if (!filters.companyKey || !Number.isSafeInteger(Number(filters.companyKey)) || Number(filters.companyKey) <= 0) throw new BadRequestException('Authenticated company is required for FX settlement report.');
    const where: string[] = ['invoice_currency <> local_currency', 'company_key = ?'];
    const params: any[] = [filters.companyKey];
    const add = (clause: string, value: any) => { where.push(clause); params.push(value); };
    if (filters.fromDate) add('payment_date >= ?', filters.fromDate);
    if (filters.toDate) add('payment_date <= ?', filters.toDate);
    if (filters.transactionType) add('transaction_type = ?', filters.transactionType.toUpperCase());
    if (filters.currency) add('invoice_currency = ?', filters.currency.toUpperCase());
    if (filters.partyId) add('party_id = ?', filters.partyId);
    if (filters.status) add('status = ?', filters.status.toUpperCase());
    if (filters.invoiceNumber) add('invoice_number LIKE ?', `%${filters.invoiceNumber}%`);
    const rows = await this.dataSource.query(
      `SELECT * FROM foreign_currency_payment_details WHERE ${where.join(' AND ')} ORDER BY payment_date DESC, id DESC`,
      params,
    );
    const summary = rows.reduce((acc: any, row: any) => {
      acc.paymentCount += 1;
      acc.gain += Number(row.realized_fx_gain_amount || 0);
      acc.loss += Number(row.realized_fx_loss_amount || 0);
      const key = `${row.invoice_currency}/${row.local_currency}`;
      const group = acc.byCurrency[key] ??= {
        invoiceCurrency: row.invoice_currency,
        localCurrency: row.local_currency,
        paymentCount: 0,
        foreignAmount: 0,
        localAmount: 0,
        gain: 0,
        loss: 0,
      };
      group.paymentCount += 1;
      group.foreignAmount += Number(row.payment_foreign_amount || 0);
      group.localAmount += Number(row.payment_local_amount || 0);
      group.gain += Number(row.realized_fx_gain_amount || 0);
      group.loss += Number(row.realized_fx_loss_amount || 0);
      return acc;
    }, { paymentCount: 0, gain: 0, loss: 0, byCurrency: {} as Record<string, any> });
    summary.byCurrency = Object.values(summary.byCurrency);
    summary.currencyCount = summary.byCurrency.length;
    return { data: rows, summary };
  }
}
