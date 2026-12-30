// src/modules/accounting/payables/services/exoneration-payment.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as path from 'path';
import PDFDocument from 'pdfkit';

import { ExonerationPaymentRepository } from '../repositories/exoneration-payment.repository';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { VoucherService } from '../../voucher/services/voucher.service';
import { BookExonerationExpenseDto } from '../dto/exoneration/book-exoneration-expense.dto';
import { CreateExonerationPaymentDto } from '../dto/exoneration/create-exoneration-payment.dto';
import { PostingService } from '../../voucher/services/posting.service';


@Injectable()
export class ExonerationPaymentService {
  private readonly logger = new Logger(ExonerationPaymentService.name);
  private readonly voucherStorageDir = path.resolve(
    process.cwd(),
    'storage',
    'exoneration-payment-receipt',
  );

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly repo: ExonerationPaymentRepository,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly voucherService: VoucherService,
    private readonly postingService: PostingService,
  ) {}

  /** Display amount = duty amount + penalty (same as list mapping). */
  private resolveAmount(ex: any): number {
    const amount = ex.amount != null ? Number(ex.amount) : 0;
    const penalty = ex.penalty_amount != null ? Number(ex.penalty_amount) : 0;
    const total = amount + penalty;
    return total > 0 ? total : amount;
  }

  /** Always returns YYYY-MM-DD (local time) or null. Safe for Date objects and strings. */
  private toYmd(v: any): string | null {
    if (!v) return null;
    if (v instanceof Date) {
      if (isNaN(v.getTime())) return null;
      const y = v.getFullYear();
      const m = String(v.getMonth() + 1).padStart(2, '0');
      const d = String(v.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const s = String(v);
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  }

  private displayRef(ex: any): string {
    return ex.check_no
      ? `EXO-${ex.check_no}`
      : `EXO-${ex.exonaration_id}`;
  }

  // ─────────────────────────────────────────────────────────────
  // BOOK EXPENSE (Dr Expense / Cr Creditor) — post immediately
  // Can be done before OR after the payment voucher.
  // ─────────────────────────────────────────────────────────────
  async bookExpense(dto: BookExonerationExpenseDto, userId: number) {
    const exo = await this.repo.findExonerationById(dto.exoneration_id);
    if (!exo) {
      throw new NotFoundException(
        `Exoneration ${dto.exoneration_id} not found`,
      );
    }

    const existing = await this.repo.findAccountingByExonerationId(
      dto.exoneration_id,
    );
    if (existing?.expense_journal_entry_id) {
      return {
        success: false,
        already_booked: true,
        message: 'Exoneration already booked',
        exoneration_id: dto.exoneration_id,
        journal_entry_id: Number(existing.expense_journal_entry_id),
        voucher_number: existing.expense_voucher_number,
      };
    }

    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException('At least two journal lines are required');
    }

    const amountLocal = this.resolveAmount(exo);
    if (amountLocal <= 0) {
      throw new BadRequestException('Exoneration has zero/negative amount');
    }

    await this.fiscalPeriodService.validateFiscalPeriod(dto.fiscal_period_id);

    const totalDebit = dto.lines.reduce(
      (s, l) => s + Number(l.debit || 0),
      0,
    );
    const totalCredit = dto.lines.reduce(
      (s, l) => s + Number(l.credit || 0),
      0,
    );
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Debit and credit totals must match');
    }
    if (Math.abs(totalDebit - amountLocal) > 0.01) {
      throw new BadRequestException(
        `Journal total must equal exoneration amount ${amountLocal.toFixed(2)}`,
      );
    }

    const ref = this.displayRef(exo);
    const journal = await this.voucherService.createManualJournal({
      date: dto.date,
      fiscal_period_id: dto.fiscal_period_id,
      narration: dto.narration,
      reference: dto.reference || ref,
      lines: dto.lines.map((l) => ({
        account_id: l.account_id,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        line_narration: l.line_narration,
      })),
      voucher_type: 'JOURNAL',
    });

    const posted = await this.voucherService.postVoucher(journal.voucher_number, {
      user_id: userId,
    });

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await this.repo.upsertExpenseBooking(
        {
          exoneration_id: dto.exoneration_id,
          company_key:
            exo.company_key != null ? Number(exo.company_key) : null,
          expense_journal_entry_id: Number(posted.journal_id),
          expense_voucher_number: String(posted.voucher_number),
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (e) {
      await queryRunner.rollbackTransaction();
      throw e;
    } finally {
      await queryRunner.release();
    }

    return {
      success: true,
      message: 'Exoneration booked to ledger',
      exoneration_id: dto.exoneration_id,
      journal_entry_id: Number(posted.journal_id),
      voucher_number: posted.voucher_number,
      expense_booked: true,
    };
  }

  // ─────────────────────────────────────────────────────────────
  // CREATE PAYMENT (posts immediately)
  //
  // Intentionally NO requirement that the exoneration is already
  // booked (Journal Voucher). Payment and Journal Voucher can be
  // created in any order — same as Purchase Expense.
  //
  // The BANK_PAYMENT voucher is created and posted in one step
  // (no draft is left behind), using a valid YYYY-MM-DD date so
  // the BP-xxxxxx-YYYY series continues correctly.
  // ─────────────────────────────────────────────────────────────
  async createPayment(dto: CreateExonerationPaymentDto, createdBy?: number) {
    const exo = await this.repo.findExonerationById(dto.exoneration_id);
    if (!exo) {
      throw new NotFoundException(
        `Exoneration ${dto.exoneration_id} not found`,
      );
    }

    // Prevent duplicate payment creation only.
    const existing = await this.repo.findExistingPayment(dto.exoneration_id);
    if (existing) {
      return {
        success: false,
        already_exists: true,
        payment_id: existing.id,
        voucher_number: existing.voucher_number,
        message: 'Payment already exists for this exoneration',
      };
    }

    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException(
        'Journal lines are required (from Book Payment modal)',
      );
    }
    if (!dto.ledger_account_id) {
      throw new BadRequestException('ledger_account_id is required');
    }

    const amountLocal = this.resolveAmount(exo);
    if (amountLocal <= 0) {
      throw new BadRequestException('Exoneration has zero/negative amount');
    }

    let fiscalPeriodId = dto.fiscal_period_id;
    if (fiscalPeriodId) {
      await this.fiscalPeriodService.validateFiscalPeriod(fiscalPeriodId);
    } else {
      const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();
      if (!period) {
        throw new BadRequestException('No active fiscal period configured');
      }
      fiscalPeriodId = period.id;
    }

    const totalDebit = dto.lines.reduce(
      (s, l) => s + Number(l.debit || 0),
      0,
    );
    const totalCredit = dto.lines.reduce(
      (s, l) => s + Number(l.credit || 0),
      0,
    );
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Lines must balance');
    }
    if (Math.abs(totalDebit - amountLocal) > 0.01) {
      throw new BadRequestException(`Total must equal ${amountLocal}`);
    }

    const ref = this.displayRef(exo);
    const localCurrency = await this.resolveLocalCurrency(exo.company_key);

    // Payment voucher date = payment date (dto.date if sent, else today).
    // NOT the exoneration date, so the BP series/year follows the actual payment period.
    const voucherDate =
      this.toYmd((dto as any).date) ?? this.toYmd(new Date())!;

    // ── Step 1: payment row ─────────────────────────────────────
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let paymentId: number;
    try {
      paymentId = await this.repo.createPayment(
        {
          exoneration_id: dto.exoneration_id,
          company_key: exo.company_key,
          invoice_number: ref,
          invoice_date: exo.date,
          amount: amountLocal,
          payment_mode: dto.payment_mode,
          ledger_account_id: dto.ledger_account_id,
          reference_no: dto.reference_no,
          narration: dto.narration,
          fiscal_period_id: fiscalPeriodId,
          currency_code: localCurrency,
          exchange_rate: 1,
          local_currency: localCurrency,
          local_amount: amountLocal,
          payment_status: 'PAYMENT_CREATED',
          created_by: createdBy ?? dto.created_by ?? 1,
          is_posted: 0,
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (e) {
      await queryRunner.rollbackTransaction();
      throw e;
    } finally {
      await queryRunner.release();
    }

    // ── Step 2: create + post the BP voucher (no draft left behind) ──
    let journal: { id: number; voucher_number: string } | undefined;
    try {
      journal = await this.voucherService.createManualJournal({
        date: voucherDate,
        fiscal_period_id: fiscalPeriodId,
        narration: dto.narration || `Exoneration payment ${ref}`,
        reference: `EXO-PAYMENT-${paymentId}`,
        lines: dto.lines.map((l) => ({
          account_id: l.account_id,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          line_narration: l.line_narration,
        })),
        // BP series, same as Purchase Expense bank payments.
        voucher_type: 'BANK_PAYMENT',
      });

      // Post by journal ID (not voucher number) so a duplicate
      // number can never resolve to the wrong journal row.
      await this.postingService.postJournal(journal.id, createdBy ?? 1);
    } catch (e) {
      // Never leave a stray draft BP voucher behind.
      if (journal?.id) {
        await this.voucherService
          .deleteVoucher(journal.id)
          .catch((err) =>
            this.logger.warn(
              `Cleanup of draft journal ${journal!.id} failed: ${err?.message}`,
            ),
          );
      }
      throw e;
    }

    const posted = {
      journal_id: journal.id,
      voucher_number: journal.voucher_number,
    };

    // ── Step 3: finalize payment + link to exoneration accounting ──
    const qr2 = this.dataSource.createQueryRunner();
    await qr2.connect();
    await qr2.startTransaction();
    try {
      await this.repo.finalizePosting(
        paymentId,
        Number(posted.journal_id),
        String(posted.voucher_number),
        qr2,
      );
      // Upserts exoneration_accounting, so it works even when the
      // expense Journal Voucher has not been booked yet.
      await this.repo.linkPaymentToAccounting(
        dto.exoneration_id,
        paymentId,
        Number(posted.journal_id),
        String(posted.voucher_number),
        exo.company_key != null ? Number(exo.company_key) : null,
        qr2,
      );
      await qr2.commitTransaction();
    } catch (e) {
      await qr2.rollbackTransaction();
      throw e;
    } finally {
      await qr2.release();
    }

    return {
      success: true,
      message: 'Exoneration payment posted',
      payment_id: paymentId,
      journal_entry_id: posted.journal_id,
      voucher_number: posted.voucher_number,
      payment_status: 'PAID',
    };
  }


  /**
   * Fetch the complete exoneration master record and derive cheque status
   * from the presence of cheque numbers.
   */
  async getExonerationDetails(exonerationId: number) {
    const exo = await this.repo.findExonerationById(exonerationId);
    if (!exo) {
      throw new NotFoundException(`Exoneration ${exonerationId} not found`);
    }
    const hasChequeNumber = (value: unknown) =>
      value != null && String(value).trim().length > 0;

    return {
      ...exo,
      cheque_created: hasChequeNumber(exo.check_no),
      penalty_cheque_created: hasChequeNumber(exo.penalty_check_no),
      expiry_notification_sent: exo.expiry_notification_sent == null
        ? null
        : (Buffer.isBuffer(exo.expiry_notification_sent)
            ? exo.expiry_notification_sent[0] === 1
            : Boolean(Number(exo.expiry_notification_sent))),
    };
  }

  async checkPaymentExists(exonerationId: number) {
    const payment = await this.repo.findExistingPayment(exonerationId);
    return { exists: !!payment, payment_id: payment?.id ?? null };
  }

  async getPayment(paymentId: number) {
    const payment = await this.repo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    return payment;
  }

  async generatePaymentVoucherPdf(paymentId: number): Promise<StreamableFile> {
    const payment = await this.repo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);

    const journalLines = payment.journal_entry_id
      ? await this.repo.findJournalLines(payment.journal_entry_id)
      : [];

    const pdfBuffer = await this.renderVoucherPdf(payment, journalLines);
    await fsp.mkdir(this.voucherStorageDir, { recursive: true });
    const savedFilename = `EXO_PAYMENT_${payment.voucher_number ?? payment.id}_${Date.now()}.pdf`;
    await fsp.writeFile(
      path.join(this.voucherStorageDir, savedFilename),
      pdfBuffer,
    );

    const fileName = `EXO_Payment_Voucher_${payment.voucher_number ?? payment.id}.pdf`;
    return new StreamableFile(pdfBuffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  private renderVoucherPdf(payment: any, journalLines: any[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc
        .fontSize(16)
        .text('Exoneration Payment Voucher', { align: 'center' });
      doc.moveDown();
      doc.fontSize(10);
      doc.text(`Voucher No: ${payment.voucher_number ?? '-'}`);
      doc.text(`Reference: ${payment.invoice_number ?? '-'}`);
      doc.text(
        `Date: ${new Date(payment.invoice_date ?? Date.now()).toLocaleDateString('en-GB')}`,
      );
      doc.text(`Currency: ${payment.currency_code ?? '-'}`);
      doc.text(`Amount: ${Number(payment.amount ?? 0).toFixed(2)}`);
      if (payment.narration) doc.text(`Narration: ${payment.narration}`);
      doc.moveDown();
      doc.fontSize(12).text('Journal Lines', { underline: true });
      doc.moveDown(0.5);

      const colX = { code: 40, name: 130, debit: 300, credit: 370, desc: 440 };
      doc.fontSize(9);
      doc.text('Code', colX.code, doc.y, { continued: true });
      doc.text('Account', colX.name, doc.y, { continued: true });
      doc.text('Debit', colX.debit, doc.y, { continued: true });
      doc.text('Credit', colX.credit, doc.y, { continued: true });
      doc.text('Description', colX.desc, doc.y);
      doc.moveDown(0.3);

      for (const line of journalLines) {
        const y = doc.y;
        doc.text(String(line.code ?? ''), colX.code, y, { width: 85 });
        doc.text(String(line.name ?? ''), colX.name, y, { width: 165 });
        doc.text(Number(line.debit ?? 0).toFixed(2), colX.debit, y, {
          width: 65,
        });
        doc.text(Number(line.credit ?? 0).toFixed(2), colX.credit, y, {
          width: 65,
        });
        doc.text(String(line.line_description ?? ''), colX.desc, y, {
          width: 115,
        });
        doc.moveDown(0.5);
      }
      doc.end();
    });
  }

  private async resolveLocalCurrency(
    _companyKey?: number | string | null,
  ): Promise<string> {
    try {
      const rows = await this.dataSource.query(
        `SELECT default_currency FROM company_fiscal_settings ORDER BY id ASC LIMIT 1`,
      );
      const code = rows?.[0]?.default_currency;
      if (code && String(code).trim()) return String(code).trim().toUpperCase();
    } catch {}
    return 'BIF';
  }
}