// src/modules/accounting/ar/repositories/ar-invoice-state.repository.ts

import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { DataSource, Repository, QueryRunner } from 'typeorm';
import { ARInvoiceState } from '../../entities/ar-invoice-state.entity';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';

@Injectable()
export class ARInvoiceStateRepository {
  private readonly logger = new Logger(ARInvoiceStateRepository.name);
  private readonly repository: Repository<ARInvoiceState>;

  constructor(private readonly dataSource: DataSource) {
    this.repository = this.dataSource.getRepository(ARInvoiceState);
  }

  private getManager(queryRunner?: QueryRunner) {
    return queryRunner ? queryRunner.manager : this.repository.manager;
  }

  async findByIdOrSourceId(idOrSourceId: number, queryRunner?: QueryRunner): Promise<ARInvoiceState | null> {
    const manager = this.getManager(queryRunner);
    return manager.findOne(ARInvoiceState, {
      where: [
        { invoice_state_id: idOrSourceId } as any,
        { source_invoice_id: idOrSourceId } as any,
      ],
    });
  }

  async findByInvoice(sourceInvoiceId: number, queryRunner?: QueryRunner): Promise<ARInvoiceState | null> {
    const manager = this.getManager(queryRunner);
    return manager.findOne(ARInvoiceState, {
      where: { source_invoice_id: sourceInvoiceId } as any,
    });
  }

  async createInvoiceState(
    context: PostingContext,
    journalEntryId: number,
    queryRunner?: QueryRunner,
  ): Promise<ARInvoiceState> {
    try {
      const manager = this.getManager(queryRunner);

      const existing = await manager.findOne(ARInvoiceState, {
        where: {
          source_invoice_id: Number(context.reference_id),
        } as any,
      });

      const rawAmount = context.invoice_amount ?? context.grand_total ?? context.amount ?? 0;
      const parsedAmount = Number(rawAmount);
      const invoiceAmount = Number.isNaN(parsedAmount) ? 0 : parsedAmount;

      const rawRate = context.exchange_rate ?? 1.0;
      const parsedRate = Number(rawRate);
      const exchangeRate = Number.isNaN(parsedRate) || parsedRate <= 0 ? 1.0 : parsedRate;

      const baseAmount = invoiceAmount * exchangeRate;

      if (existing) {
        existing.invoice_no =
          context.reference_no ?? existing.invoice_no;

        existing.invoice_date =
          context.invoice_date
            ? new Date(context.invoice_date)
            : existing.invoice_date;

        existing.due_date =
          context.due_date
            ? new Date(context.due_date)
            : existing.due_date;

        existing.client_id =
          Number(context.client_id);

        existing.invoice_amount =
          invoiceAmount;

        // Preserve payments already received
        existing.outstanding_amount =
          Math.max(
            invoiceAmount - Number(existing.received_amount || 0),
            0,
          );

        existing.payment_status =
          existing.received_amount > 0
            ? existing.outstanding_amount <= 0
              ? 'PAID'
              : 'PARTIAL'
            : 'UNPAID';

        existing.currency_code =
          context.currency ?? existing.currency_code;

        existing.exchange_rate =
          exchangeRate;

        existing.base_amount =
          baseAmount;

        existing.base_outstanding =
          existing.outstanding_amount * exchangeRate;

        existing.gl_posted = true;

        existing.book_value = invoiceAmount;

        return await manager.save(existing);
      }

      const invoiceState = manager.create(ARInvoiceState, {
        source_invoice_id: Number(context.reference_id),
        invoice_no: context.reference_no,
        invoice_date: context.invoice_date ? new Date(context.invoice_date) : new Date(),
        due_date: context.due_date ? new Date(context.due_date) : new Date(),
        client_id: Number(context.client_id),
        // company_key is optional and stored exactly as supplied. No default
        // value, no forced string coercion masking undefined as "DEFAULT",
        // no validation gate.
        company_key: context.company_key,
        invoice_amount: invoiceAmount,
        received_amount: 0,
        outstanding_amount: invoiceAmount,
        payment_status: 'UNPAID',
        currency_code: context.currency ?? 'BIF',
        exchange_rate: exchangeRate,
        base_amount: baseAmount,
        base_outstanding: baseAmount,
        gl_posted: true,
        book_value: invoiceAmount,
      } as any);

      return await manager.save(ARInvoiceState, invoiceState);
    } catch (error: any) {
      this.logger.error(`Database Write Abort inside ar_invoice_state: ${error.message}`);
      throw new InternalServerErrorException(`AR Subsystem Repository Write Error: ${error.message}`);
    }
  }

  async updateOutstanding(invoiceId: number, newOutstanding: number, queryRunner?: QueryRunner): Promise<void> {
    const manager = this.getManager(queryRunner);
    await manager.update(
      ARInvoiceState,
      { source_invoice_id: invoiceId } as any,
      {
        outstanding_amount: newOutstanding,
        payment_status: newOutstanding <= 0 ? 'PAID' : 'PARTIAL',
      } as any,
    );
  }

  /**
   * Applies a payment allocation to an invoice state row. Updates
   * received_amount, outstanding_amount, payment_status, and
   * last_receipt_date — matching Python's post-allocation logic.
   * Uses bound parameters (no string interpolation).
   */
  async applyPayment(invoiceStateId: number, amount: number, queryRunner?: QueryRunner): Promise<void> {
    const manager = this.getManager(queryRunner);
    await manager
      .createQueryBuilder()
      .update(ARInvoiceState)
      .set({
        received_amount: () => `received_amount + :amount`,
        outstanding_amount: () => `outstanding_amount - :amount`,
        payment_status: () =>
          `CASE WHEN outstanding_amount - :amount <= 0.01 THEN 'PAID' ELSE 'PARTIAL' END`,
        last_receipt_date: new Date(),
      } as any)
      .setParameters({ amount })
      .where('invoice_state_id = :invoiceStateId', { invoiceStateId })
      .execute();
  }

  async markPaid(invoiceId: number, queryRunner?: QueryRunner): Promise<void> {
    const manager = this.getManager(queryRunner);
    await manager.update(
      ARInvoiceState,
      { source_invoice_id: invoiceId } as any,
      {
        outstanding_amount: 0,
        payment_status: 'PAID',
      } as any,
    );
  }

  /**
   * Applies a credit note against an invoice's outstanding balance. Reduces
   * invoice_amount and outstanding_amount by min(creditAmount, outstanding);
   * anything beyond what's still outstanding is returned as `excess` for the
   * caller to park as an ON_ACCOUNT balance instead of going negative.
   */
  async applyCreditNote(
    sourceInvoiceId: number,
    creditAmount: number,
    queryRunner?: QueryRunner,
  ): Promise<{ appliedToInvoice: number; excess: number }> {
    const manager = this.getManager(queryRunner);
    const invoice = await manager.findOne(ARInvoiceState, {
      where: { source_invoice_id: sourceInvoiceId } as any,
    });

    if (!invoice) {
      this.logger.warn(
        `[CREDIT NOTE] No ar_invoice_state row for source_invoice_id=${sourceInvoiceId}; entire amount treated as excess.`,
      );
      return { appliedToInvoice: 0, excess: creditAmount };
    }

    const outstanding = Number(invoice.outstanding_amount || 0);
    const appliedToInvoice = Math.min(creditAmount, outstanding);
    const excess = creditAmount - appliedToInvoice;

    invoice.invoice_amount = Number(invoice.invoice_amount) - creditAmount;
    invoice.outstanding_amount = Math.max(0, outstanding - appliedToInvoice);
    invoice.payment_status =
      invoice.outstanding_amount <= 0.01
        ? 'PAID'
        : Number(invoice.received_amount || 0) > 0
        ? 'PARTIAL'
        : invoice.payment_status;

    await manager.save(invoice);

    return { appliedToInvoice, excess };
  }
}