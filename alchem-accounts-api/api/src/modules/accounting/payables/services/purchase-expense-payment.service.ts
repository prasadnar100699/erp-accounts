// src/modules/accounting/payables/services/purchase-expense-payment.service.ts
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Logger,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as path from 'path';
import PDFDocument from 'pdfkit';

import { PurchaseExpensePaymentRepository } from '../repositories/purchase-expense-payment.repository';
import { PurchaseExpenseRepository } from '../repositories/purchase-expense.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { BankSlipFactory } from '../../bank-slip/factory/bank-slip.factory';
import { PdfService } from '../../bank-slip/services/pdf.service';
import { BankSlipTemplateRepository } from '../../bank-slip/repositories/bank-slip-template.repository';
import { SlipData } from '../../bank-slip/interfaces/slip-data.interface';
import { numberToWords } from '../../bank-slip/utils/number-to-words';
import { CashTransactionRepository } from '../../cashier/repositories/cash-transaction.repository';
import { VoucherService } from '../../voucher/services/voucher.service';
import { AllocateCashPaymentDto } from '../dto/purchase-expense/allocate-cash-payment.dto';
import { CreatePurchaseExpensePaymentDto } from '../dto/purchase-expense/create-purchase-expense-payment.dto';
import { CreateInternationalPurchaseExpensePaymentDto } from '../dto/purchase-expense/create-international-purchase-expense-payment.dto';
import { ConfirmPurchaseExpensePaymentDto } from '../dto/purchase-expense/confirm-purchase-expense-payment.dto';
import { CreateCashPurchaseExpensePaymentDto } from '../dto/purchase-expense/create-cash-purchase-expense-payment.dto';
import { BookPurchaseExpenseDto } from '../dto/purchase-expense/book-purchase-expense.dto';
import { PostingService } from '../../voucher/services/posting.service';
import { CashAllocationFilterDto } from '../dto/filters/cash-allocation-filter.dto';
import { assertDateRange } from '../utils/filter.util';
import { getBusinessToday } from '../../../../common/date/business-date.util';

const PE_PAYMENT_EVENT_CODE = 'PURCHASE_EXPENSE_PAYMENT';

@Injectable()
export class PurchaseExpensePaymentService {
  private readonly logger = new Logger(PurchaseExpensePaymentService.name);
  private readonly slipStorageDir = path.resolve(
    process.cwd(),
    'storage',
    'purchase-expense-bank-slips',
  );
  private readonly voucherStorageDir = path.resolve(
    process.cwd(),
    'storage',
    'purchase-expense-payment-receipt',
  );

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

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
    private readonly paymentRepo: PurchaseExpensePaymentRepository,
    private readonly expenseRepo: PurchaseExpenseRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly bankSlipFactory: BankSlipFactory,
    private readonly pdfService: PdfService,
    private readonly bankSlipTemplateRepository: BankSlipTemplateRepository,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly voucherService: VoucherService,
    private readonly postingService: PostingService,
  ) {}

  // ─────────────────────────────────────────────────────────────
  // BOOK EXPENSE (Dr Expense / Cr Creditor) — post immediately
  // ─────────────────────────────────────────────────────────────
  async bookExpense(dto: BookPurchaseExpenseDto, userId: number) {
    const expense = await this.expenseRepo.findById(dto.expense_id);
    if (!expense) {
      throw new NotFoundException(`Purchase Expense ${dto.expense_id} not found`);
    }

    const existing = await this.paymentRepo.findAccountingByExpenseId(dto.expense_id);
    if (existing?.expense_journal_entry_id) {
      return {
        success: false,
        already_booked: true,
        message: 'Expense already booked',
        expense_id: dto.expense_id,
        journal_entry_id: Number(existing.expense_journal_entry_id),
        voucher_number: existing.expense_voucher_number,
      };
    }

    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException('At least two journal lines are required');
    }

    const amountForeign = Number(expense.amount ?? 0);
    if (amountForeign <= 0) {
      throw new BadRequestException('Expense has zero/negative amount');
    }

    const paymentCurrency = (expense.currency_code || 'BIF')
      .toString()
      .trim()
      .toUpperCase();
    const invoiceDate = expense.date ? new Date(expense.date) : new Date(dto.date);
    const localCurrency = await this.resolveLocalCurrency(expense.company_key);
    const fxRate = await this.resolveFxRate(paymentCurrency, invoiceDate, localCurrency);
    if (fxRate == null) {
      throw new BadRequestException(`FX rate missing for ${paymentCurrency}`);
    }
    const amountLocal = Math.round(amountForeign * fxRate * 100) / 100;

    await this.fiscalPeriodService.validateFiscalPeriod(dto.fiscal_period_id);

    const totalDebit = dto.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
    const totalCredit = dto.lines.reduce((s, l) => s + Number(l.credit || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Debit and credit totals must match');
    }
    if (Math.abs(totalDebit - amountLocal) > 0.01) {
      throw new BadRequestException(
        `Journal total must equal expense local amount ${amountLocal.toFixed(2)}`,
      );
    }

    const journal = await this.voucherService.createManualJournal({
      date: dto.date,
      fiscal_period_id: dto.fiscal_period_id,
      narration: dto.narration,
      reference: dto.reference || expense.invoice_number || `PE-${dto.expense_id}`,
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
      await this.paymentRepo.upsertExpenseBooking(
        {
          expense_id: dto.expense_id,
          company_key:
            expense.company_key != null ? Number(expense.company_key) : null,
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

    // Inventory DB is a separate connection, outside the accounts-DB transaction
    // (same pattern as updatePaymentWaitingStatus() elsewhere in this codebase).
    // Best-effort: the journal is already posted and committed above, so a
    // failure here shouldn't fail the whole request — just log it.
    try {
      await this.expenseRepo.markAccountingBooked(dto.expense_id, String(posted.voucher_number));
    } catch (err) {
      this.logger.error(
        `Failed to sync accounting_status to purchase_expense for expense ${dto.expense_id}`,
        err,
      );
    }

    return {
      success: true,
      message: 'Importation expense booked to ledger. JV Created',
      expense_id: dto.expense_id,
      journal_entry_id: Number(posted.journal_id),
      voucher_number: posted.voucher_number,
      expense_booked: true,
    };
  }

  // ─────────────────────────────────────────────────────────────
  // CREATE PAYMENT (posts immediately, no draft left behind)
  // ─────────────────────────────────────────────────────────────
  async createPayment(
    expenseId: number,
    dto: CreatePurchaseExpensePaymentDto,
    createdBy?: number,
  ) {
    const expense = await this.expenseRepo.findById(expenseId);
    if (!expense) {
      throw new NotFoundException(`Purchase Expense ${expenseId} not found`);
    }

    const method = String(expense.payment_method || '').trim().toUpperCase();
    if (method === 'CASH') {
      throw new BadRequestException('Use cash endpoints for CASH expenses');
    }

    // Prevent duplicate payment creation.
    // There is intentionally NO requirement that the expense is already booked.
    const existing = await this.paymentRepo.findExistingPayment(expenseId);
    if (existing) {
      return {
        success: false,
        already_exists: true,
        payment_id: existing.id,
        voucher_number: existing.voucher_number,
        message: 'Payment already exists for this expense',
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

    // ── AMOUNT / FX ──────────────────────────────────────────
    const amountForeign = Number(expense.amount ?? 0);
    if (amountForeign <= 0) {
      throw new BadRequestException('Expense has zero/negative amount');
    }

    const paymentCurrency = (expense.currency_code || 'BIF')
      .toString()
      .trim()
      .toUpperCase();

    const invoiceDate = expense.date ? new Date(expense.date) : new Date();
    const localCurrency = await this.resolveLocalCurrency(expense.company_key);

    const paymentFxRate = await this.resolveFxRate(
      paymentCurrency,
      invoiceDate,
      localCurrency,
    );
    if (paymentFxRate == null) {
      throw new BadRequestException(
        `Exchange rate not found for ${paymentCurrency} on ${invoiceDate
          .toISOString()
          .slice(0, 10)}`,
      );
    }

    const amountLocal = Math.round(amountForeign * paymentFxRate * 100) / 100;

    // ── FISCAL PERIOD ────────────────────────────────────────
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

    // ── VALIDATE JOURNAL LINES ───────────────────────────────
    const totalDebit = dto.lines.reduce(
      (sum, line) => sum + Number(line.debit || 0),
      0,
    );
    const totalCredit = dto.lines.reduce(
      (sum, line) => sum + Number(line.credit || 0),
      0,
    );
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Lines must balance');
    }
    if (Math.abs(totalDebit - amountLocal) > 0.01) {
      throw new BadRequestException(`Total must equal ${amountLocal}`);
    }

    // Voucher date = payment date (dto.date / dto.payment_date if sent, else today).
    // NOT the invoice date, so the BP series/year follows the actual payment period.
    const voucherDate =
      this.toYmd((dto as any).date) ??
      this.toYmd((dto as any).payment_date) ??
      this.toYmd(new Date())!;

    // ── STEP 1: payment record ───────────────────────────────
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let paymentId: number;
    try {
      paymentId = await this.paymentRepo.createPayment(
        {
          expense_id: expenseId,
          supporting_accounts_key: expense.supporting_accounts_key,
          company_key: expense.company_key,
          invoice_number:
            expense.invoice_number || expense.invoice_or_voucher_number,
          invoice_date: expense.date,
          amount: amountForeign,
          payment_mode: dto.payment_mode,
          ledger_account_id: dto.ledger_account_id,
          reference_no: dto.reference_no,
          narration: dto.narration,
          fiscal_period_id: fiscalPeriodId,
          currency_code: paymentCurrency,
          exchange_rate: paymentFxRate,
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

    // ── STEP 2: create + post BP voucher (no draft left behind) ──
    let journal: { id: number; voucher_number: string } | undefined;
    try {
      journal = await this.voucherService.createManualJournal({
        date: voucherDate,
        fiscal_period_id: fiscalPeriodId,
        narration:
          dto.narration ||
          `PE payment ${expense.invoice_number || expenseId}`,
        reference: `PE-PAYMENT-${paymentId}`,
        lines: dto.lines.map((line) => ({
          account_id: line.account_id,
          debit: Number(line.debit || 0),
          credit: Number(line.credit || 0),
          line_narration: line.line_narration,
        })),
        // Keep BANK_PAYMENT so the voucher gets the BP series.
        voucher_type: 'BANK_PAYMENT',
      });

      // Post by journal ID, not voucher number, so a duplicate
      // number can never resolve to the wrong journal row.
      await this.postingService.postJournal(journal.id, createdBy ?? 1);
    } catch (e) {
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

    // ── STEP 3: finalize payment posting ─────────────────────
    const qr2 = this.dataSource.createQueryRunner();
    await qr2.connect();
    await qr2.startTransaction();
    try {
      await this.paymentRepo.finalizePosting(
        paymentId,
        Number(posted.journal_id),
        String(posted.voucher_number),
        qr2,
      );
      await this.paymentRepo.linkPaymentToAccounting(expenseId, paymentId, qr2);
      await qr2.commitTransaction();
    } catch (e) {
      await qr2.rollbackTransaction();
      throw e;
    } finally {
      await qr2.release();
    }

    // ── STEP 4: sync status to inventory DB (best-effort) ────
    try {
      await this.expenseRepo.markPaymentPosted(
        expenseId,
        String(posted.voucher_number),
      );
    } catch (err) {
      this.logger.error(
        `Failed to sync accounting_status to purchase_expense for expense ${expenseId}`,
        err,
      );
    }

    return {
      success: true,
      message: 'Purchase expense payment posted',
      payment_id: paymentId,
      journal_entry_id: posted.journal_id,
      voucher_number: posted.voucher_number,
      payment_status: 'PAID',
    };
  }

  // ─────────────────────────────────────────────────────────────
  // INTERNATIONAL (legacy — prefer createPayment after bookExpense)
  // ─────────────────────────────────────────────────────────────
  async createInternationalPayment(
    expenseId: number,
    dto: CreateInternationalPurchaseExpensePaymentDto,
    createdBy?: number,
  ) {
    return this.createPayment(
      expenseId,
      {
        expense_id: expenseId,
        payment_mode: dto.payment_mode,
        ledger_account_id: dto.ledger_account_id,
        created_by: createdBy,
      } as CreatePurchaseExpensePaymentDto,
      createdBy,
    );
  }

  async checkPaymentExists(expenseId: number) {
    const payment = await this.paymentRepo.findByExpenseId(expenseId);
    return { exists: !!payment, payment_id: payment?.id ?? null };
  }

  async getPayment(paymentId: number) {
    const payment = await this.paymentRepo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    return payment;
  }

  // ─────────────────────────────────────────────────────────────
  // BANK SLIP / CONFIRM (legacy — optional)
  // ─────────────────────────────────────────────────────────────
  async generateBankSlip(paymentId: number) {
    const payment = await this.paymentRepo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    if (payment.payment_status === 'BANK_SLIP_GENERATED') {
      return this.regenerateBankSlip(paymentId);
    }
    if (payment.payment_status !== 'PAYMENT_CREATED') {
      throw new BadRequestException(
        `Cannot generate slip. Status: ${payment.payment_status}`,
      );
    }
    const filepath = await this.generatePEBankSlip(
      paymentId,
      payment.bank_id ?? null,
      { invoice_number: payment.invoice_number },
      Number(payment.amount ?? 0),
    );
    return {
      success: true,
      message: 'Bank slip generated',
      bank_slip_path: filepath,
    };
  }

  async downloadBankSlip(paymentId: number): Promise<StreamableFile> {
    const payment = await this.paymentRepo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException('Payment not found');
    if (!payment.bank_slip_path) {
      throw new BadRequestException('Bank slip not generated yet');
    }
    const absolutePath = path.isAbsolute(payment.bank_slip_path)
      ? payment.bank_slip_path
      : path.resolve(process.cwd(), 'storage', payment.bank_slip_path);
    await fsp.access(absolutePath).catch(() => {
      throw new NotFoundException(`Bank slip file missing: ${absolutePath}`);
    });
    const fileName = `PE_Bank_Slip_${payment.invoice_number ?? payment.id}.pdf`;
    return new StreamableFile(fs.createReadStream(absolutePath), {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  async regenerateBankSlip(paymentId: number) {
    const payment = await this.paymentRepo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    if (payment.bank_slip_path) {
      const old = path.isAbsolute(payment.bank_slip_path)
        ? payment.bank_slip_path
        : path.resolve(process.cwd(), 'storage', payment.bank_slip_path);
      await fsp.unlink(old).catch(() => {});
    }
    const filepath = await this.generatePEBankSlip(
      paymentId,
      payment.bank_id ?? null,
      { invoice_number: payment.invoice_number },
      Number(payment.amount ?? 0),
    );
    return {
      success: true,
      message: 'Bank slip regenerated',
      bank_slip_path: filepath,
    };
  }

  async confirmPayment(
    paymentId: number,
    dto: ConfirmPurchaseExpensePaymentDto,
    file: Express.Multer.File,
    userId: number,
  ) {
    const payment = await this.paymentRepo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.payment_status !== 'BANK_SLIP_GENERATED') {
      throw new BadRequestException(
        `Cannot confirm. Current status: ${payment.payment_status}`,
      );
    }
    if (!file) throw new BadRequestException('Payment proof is required');
    if (
      !dto.utr_no?.trim() ||
      !dto.transaction_no?.trim() ||
      !dto.transaction_date
    ) {
      throw new BadRequestException('UTR, Transaction No and Date are required');
    }

    const uploadDir = path.resolve(process.cwd(), 'storage', 'payment-proofs');
    await fsp.mkdir(uploadDir, { recursive: true });
    const ext = path.extname(file.originalname);
    const filename = `PE_PROOF_${paymentId}_${Date.now()}${ext}`;
    const filepath = path.join(uploadDir, filename);
    await fsp.writeFile(filepath, file.buffer);
    const proofRelativePath = path.join('payment-proofs', filename);

    let fiscalPeriodId = payment.fiscal_period_id;
    if (!fiscalPeriodId) {
      const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();
      if (!period) throw new BadRequestException('No active fiscal period');
      fiscalPeriodId = period.id;
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let journalEntryId: number;
    let voucherNumber: string;

    try {
      const transactionDate = new Date(dto.transaction_date);
      const amountForeign = Number(payment.amount ?? 0);
      const paymentCurrency = String(payment.currency_code || 'BIF')
        .trim()
        .toUpperCase();
      const localCurrency = await this.resolveLocalCurrency(payment.company_key);
      let paymentFxRate =
        payment.exchange_rate != null ? Number(payment.exchange_rate) : null;
      if (paymentFxRate == null || paymentFxRate <= 0) {
        paymentFxRate = await this.resolveFxRate(
          paymentCurrency,
          transactionDate,
          localCurrency,
        );
      }
      if (paymentFxRate == null) {
        throw new BadRequestException(`FX rate missing for ${paymentCurrency}`);
      }
      const amountLocal = Math.round(amountForeign * paymentFxRate * 100) / 100;

      const context: PostingContext = {
        reference_type: 'PURCHASE_EXPENSE',
        reference_id: payment.id,
        reference_no: payment.invoice_number,
        invoice_number: payment.invoice_number,
        date: transactionDate,
        payment_date: transactionDate,
        supplier_key: payment.supporting_accounts_key,
        company_key: payment.company_key
          ? String(payment.company_key)
          : undefined,
        company_id: Number(payment.company_key) || 1,
        amount: amountLocal,
        total_amount: amountLocal,
        net_amount: amountLocal,
        debit_account_id: payment.ledger_account_id,
        bank_id: payment.bank_id ?? undefined,
        payment_mode: payment.payment_mode,
        fiscal_period_id: fiscalPeriodId,
        currency: localCurrency,
        exchange_rate: paymentFxRate,
        foreign_currency:
          paymentCurrency !== localCurrency ? paymentCurrency : undefined,
        foreign_amount:
          paymentCurrency !== localCurrency ? amountForeign : undefined,
        narration:
          dto.remarks || payment.narration || `PE Payment - UTR ${dto.utr_no}`,
        created_by: userId,
      } as PostingContext;

      const result = await this.eventPostingService.postEvent(
        PE_PAYMENT_EVENT_CODE,
        context,
        queryRunner,
      );
      if (result.status !== 'SUCCESS' || result.journalEntryId == null) {
        throw new BadRequestException(`Posting failed: ${JSON.stringify(result)}`);
      }

      journalEntryId = result.journalEntryId;
      voucherNumber = result.voucherNumber ?? payment.voucher_number ?? '';

      await this.paymentRepo.finalizePosting(
        paymentId,
        journalEntryId,
        voucherNumber,
        queryRunner,
      );
      await this.paymentRepo.updateConfirmedPayment(
        {
          paymentId,
          utrNo: dto.utr_no,
          transactionNo: dto.transaction_no,
          transactionDate,
          proofPath: proofRelativePath,
          remarks: dto.remarks ?? '',
          userId,
          localCurrency,
          localAmount: amountLocal,
          exchangeRate: paymentFxRate,
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      await fsp.unlink(filepath).catch(() => {});
      throw error;
    } finally {
      await queryRunner.release();
    }

    return {
      success: true,
      message: 'Payment confirmed and posted',
      payment_id: paymentId,
      journal_entry_id: journalEntryId,
      voucher_number: voucherNumber,
      payment_status: 'PAID',
    };
  }

  async generatePaymentVoucherPdf(paymentId: number): Promise<StreamableFile> {
    const payment = await this.paymentRepo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);

    const journalLines = payment.journal_entry_id
      ? await this.paymentRepo.findJournalLines(payment.journal_entry_id)
      : [];

    const pdfBuffer = await this.renderVoucherPdf(payment, journalLines);
    await fsp.mkdir(this.voucherStorageDir, { recursive: true });
    const savedFilename = `PE_PAYMENT_${payment.voucher_number ?? payment.id}_${Date.now()}.pdf`;
    await fsp.writeFile(
      path.join(this.voucherStorageDir, savedFilename),
      pdfBuffer,
    );

    const fileName = `Bank_Payment_Voucher_${payment.voucher_number ?? payment.id}.pdf`;
    return new StreamableFile(pdfBuffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  // ─────────────────────────────────────────────────────────────
  // CASH
  // ─────────────────────────────────────────────────────────────
  async createCashPayment(
    dto: CreateCashPurchaseExpensePaymentDto,
    userId: number,
  ) {
    const expense = await this.expenseRepo.findById(dto.expense_id);
    if (!expense) throw new NotFoundException('Purchase expense not found');

    const method = String(expense.payment_method || '').trim().toUpperCase();
    if (method !== 'CASH') {
      throw new BadRequestException(
        'Only CASH payment method can be confirmed here',
      );
    }

    const existing = await this.paymentRepo.findByExpenseId(dto.expense_id);
    if (existing) {
      throw new ConflictException(
        'Cash payment already recorded for this expense',
      );
    }

    let ledgerAccountId = dto.ledger_account_id ?? null;
    if (ledgerAccountId == null) {
      ledgerAccountId = await this.resolveDefaultCashLedgerId();
    }
    if (ledgerAccountId == null) {
      throw new BadRequestException('No Cash ledger account configured');
    }

    const amount = Number(expense.amount ?? 0);
    const currency = String(expense.currency_code || 'BIF').toUpperCase();
    const localCurrency = await this.resolveLocalCurrency(expense.company_key);
    const fxRate =
      currency === localCurrency
        ? 1
        : (await this.resolveFxRate(
            currency,
            new Date(expense.date || Date.now()),
            localCurrency,
          )) ?? 1;
    const localAmount = Math.round(amount * fxRate * 100) / 100;
    const narration =
      dto.narration?.trim() ||
      dto.remarks?.trim() ||
      `Cash paid - PE ${expense.invoice_number || dto.expense_id}`;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let paymentId: number;
    try {
      paymentId = await this.paymentRepo.createPayment(
        {
          expense_id: dto.expense_id,
          supporting_accounts_key: expense.supporting_accounts_key,
          company_key: expense.company_key,
          invoice_number:
            expense.invoice_number || expense.invoice_or_voucher_number,
          invoice_date: expense.date,
          amount,
          payment_mode: 'CASH',
          ledger_account_id: ledgerAccountId,
          bank_id: null,
          reference_no: null,
          narration,
          fiscal_period_id: null,
          currency_code: currency,
          exchange_rate: fxRate,
          local_currency: localCurrency,
          local_amount: localAmount,
          payment_status: 'PAYMENT_CREATED',
          is_posted: 0,
          created_by: userId,
        },
        queryRunner,
      );
      await this.cashTxRepo.insert(
        {
          source_type: 'PURCHASE_EXPENSE',
          source_id: dto.expense_id,
          source_ref:
            expense.invoice_number || expense.invoice_or_voucher_number,
          company_key:
            expense.company_key != null ? Number(expense.company_key) : null,
          payment_date:
            dto.payment_date || getBusinessToday(),
          amount,
          currency_code: currency,
          local_currency: localCurrency,
          exchange_rate: fxRate,
          local_amount: localAmount,
          narration,
          receiver_name: dto.receiver_name.trim(),
          paid_by: userId,
          ledger_account_id: ledgerAccountId,
          purchase_expense_payment_id: paymentId,
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    return {
      success: true,
      message: 'Cash payment recorded (not posted to ledger)',
      payment_id: paymentId,
      expense_id: dto.expense_id,
      payment_status: 'PAYMENT_CREATED',
      is_posted: false,
    };
  }

    /**
   * ALL cash purchase expenses with their cash/allocation status.
   *   NOT_PAID  -> no payment row yet
   *   CASH_PAID -> cash paid, journal not allocated/posted yet
   *   PAID      -> cash allocated and posted to the ledger
   */
  async getPendingCashAllocations(
    companyKey?: number,
    filters: CashAllocationFilterDto = {},
  ) {
    assertDateRange(filters.date_from, filters.date_to);
    const expenses = await this.expenseRepo.findCashPurchaseExpenses(
      companyKey,
      filters,
    );
    if (!expenses.length) return [];

    const ids = expenses.map((e) => Number(e.expense_id)).filter(Boolean);
    const ph = ids.map(() => '?').join(',');

    const [payRows, accRows, localCurrency] = await Promise.all([
      this.dataSource
        .query(
          `
          SELECT
            pep.id, pep.expense_id, pep.payment_status, pep.is_posted,
            pep.voucher_number, pep.ledger_account_id, pep.amount,
            pep.currency_code, pep.exchange_rate, pep.local_currency,
            pep.local_amount, pep.narration, pep.created_at,
            ct.id AS cash_transaction_id, ct.payment_date, ct.payee_name
          FROM purchase_expense_payments pep
          LEFT JOIN cash_transactions ct
            ON ct.purchase_expense_payment_id = pep.id
          WHERE pep.expense_id IN (${ph})
          ORDER BY pep.id DESC
          `,
          ids,
        )
        .catch(() => []),
      this.dataSource
        .query(
          `
          SELECT expense_id, expense_journal_entry_id, expense_voucher_number
          FROM purchase_expense_accounting
          WHERE expense_id IN (${ph})
          `,
          ids,
        )
        .catch(() => []),
      this.resolveLocalCurrency(companyKey),
    ]);

    const payMap = new Map<number, any>();
    for (const p of payRows as any[]) {
      const k = Number(p.expense_id);
      if (!payMap.has(k)) payMap.set(k, p); // newest row wins
    }
    const accMap = new Map<number, any>(
      (accRows as any[]).map((a) => [Number(a.expense_id), a]),
    );

    const rows = await Promise.all(
      expenses.map(async (e) => {
        const expenseId = Number(e.expense_id);
        const pay = payMap.get(expenseId);
        const acc = accMap.get(expenseId);

        const currency = String(e.currency_code || localCurrency || 'BIF')
          .trim()
          .toUpperCase();
        const amount = Number(e.amount ?? 0);

        // Paid rows keep the rate used at payment time; unpaid rows use the invoice-date rate.
        let fxRate: number | null =
          pay?.exchange_rate != null ? Number(pay.exchange_rate) : null;
        if (fxRate == null) {
          fxRate = await this.resolveFxRate(
            currency,
            e.date ? new Date(e.date) : new Date(),
            localCurrency,
          ).catch(() => null);
        }
        const localAmount =
          pay?.local_amount != null
            ? Number(pay.local_amount)
            : fxRate != null
              ? Math.round(amount * fxRate * 100) / 100
              : null;

        const expenseBooked = !!acc?.expense_journal_entry_id;
        const isPosted =
          !!pay &&
          (Number(pay.is_posted) === 1 ||
            String(pay.payment_status || '').toUpperCase() === 'PAID');

        const status: 'NOT_PAID' | 'CASH_PAID' | 'PAID' = isPosted
          ? 'PAID'
          : pay
            ? 'CASH_PAID'
            : 'NOT_PAID';

        return {
          paymentId: pay ? Number(pay.id) : null,
          expenseId,
          invoiceNumber: e.invoice_number || e.invoice_or_voucher_number,
          invoiceDate: e.date,
          paymentDate: pay?.payment_date || pay?.created_at || null,
          amount,
          localAmount,
          currencyCode: currency,
          localCurrency,
          exchangeRate: fxRate,
          payeeName: pay?.payee_name || e.supporting_account_name || null,

          // ── Display columns for Cash Allocation table ──
          accountName: e.supporting_account_name ?? null,
          parameterNames: e.parameter_names ?? null,
          containerNo: e.container_no ?? null,
          paymentMethod: e.payment_method ?? 'CASH',
          approvedBy: null,

          narration: pay?.narration ?? e.remarks ?? null,
          cashLedgerId:
            pay?.ledger_account_id != null ? Number(pay.ledger_account_id) : null,
          cashTransactionId:
            pay?.cash_transaction_id != null
              ? Number(pay.cash_transaction_id)
              : null,

          status,
          cashPaid: status !== 'NOT_PAID',
          cashAllocated: status === 'PAID',
          expenseBooked,
          expenseJournalPosted: expenseBooked,
          expenseVoucherNumber: acc?.expense_voucher_number ?? null,
          isPosted,
          paymentPosted: isPosted,
          paymentVoucherNumber: pay?.voucher_number ?? null,
        };
      }),
    );

    const currency = filters.currency_code?.trim().toUpperCase();

    return rows.filter(
      (row) =>
        (!filters.status || row.status === filters.status) &&
        (!filters.expense_booked ||
          row.expenseBooked === (filters.expense_booked === 'YES')) &&
        (!currency || row.currencyCode === currency),
    );
  }

  async allocateCashPayment(
    paymentId: number,
    dto: AllocateCashPaymentDto,
    userId: number,
  ) {
    const payment = await this.paymentRepo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException('Cash payment not found');
    if (String(payment.payment_mode || '').toUpperCase() !== 'CASH') {
      throw new BadRequestException('Only cash payments can be allocated');
    }
    if (Number(payment.is_posted || 0) !== 0) {
      throw new BadRequestException('Cash payment is already posted');
    }
    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException('At least two allocation lines are required');
    }

    const totalDebit = dto.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
    const totalCredit = dto.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
    const expected = Number(payment.local_amount ?? payment.amount ?? 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Debit and credit totals must match');
    }
    if (Math.abs(totalDebit - expected) > 0.01) {
      throw new BadRequestException(`Allocation total must equal ${expected.toFixed(2)}`);
    }

    const journal = await this.voucherService.createManualJournal({
      date: dto.date,
      fiscal_period_id: dto.fiscal_period_id,
      narration: dto.narration,
      reference: `PE-PAYMENT-${paymentId}`,
      lines: dto.lines,
      voucher_type: 'JOURNAL',
    });
    const posted = await this.voucherService.postVoucher(journal.voucher_number, {
      user_id: userId,
    });

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await this.paymentRepo.finalizePosting(
        paymentId,
        Number(posted.journal_id),
        String(posted.voucher_number),
        queryRunner,
      );
      await this.cashTxRepo.markPosted(
        paymentId,
        Number(posted.journal_id),
        String(posted.voucher_number),
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    // Best-effort inventory-DB sync — separate connection, outside the
    // accounts-DB transaction above.
    try {
      await this.expenseRepo.markPaymentPosted(payment.expense_id, String(posted.voucher_number));
    } catch (err) {
      this.logger.error(
        `Failed to sync accounting_status to purchase_expense for expense ${payment.expense_id}`,
        err,
      );
    }

    return {
      success: true,
      paymentId,
      journalEntryId: Number(posted.journal_id),
      voucherNumber: posted.voucher_number,
      message: 'Cash payment allocated and posted successfully',
    };
  }

  // ─────────────────────────────────────────────────────────────
  // PRIVATE
  // ─────────────────────────────────────────────────────────────
  private async generatePEBankSlip(
    paymentId: number,
    bankId: number | null,
    invoice: { invoice_number?: string },
    amount: number,
  ): Promise<string> {
    const templateUid = await this.resolveBankSlipTemplateUid(bankId);
    const template = this.bankSlipFactory.getTemplate(templateUid);

    let companyBank: any = null;
    if (bankId != null) {
      companyBank = await this.paymentRepo.findCompanyBankAccount(bankId);
    }

    const paymentRow = await this.paymentRepo.findPaymentById(paymentId);
    const beneficiaryName =
      paymentRow?.supporting_account_name || 'Beneficiary';
    const currency = paymentRow?.currency_code || 'BIF';

    const slipData: SlipData = {
      beneficiary_name: beneficiaryName,
      beneficiary_address: '',
      beneficiary_bank: '',
      swift_bic: '',
      account_iban: '',
      amount_figures: amount.toFixed(2),
      amount_letters: numberToWords(amount, currency),
      currency,
      sender_name: companyBank?.company_name ?? 'ALCHEM LTD',
      sender_address: companyBank?.company_address ?? '',
      sender_account: companyBank?.account_number ?? '',
      motif: `Purchase Expense Payment - ${invoice.invoice_number}`,
      date: new Date().toLocaleDateString('en-GB'),
    };

    const pdfBuffer = await this.pdfService.renderSlip(template, slipData);
    await fsp.mkdir(this.slipStorageDir, { recursive: true });
    const fileName = `PE_BANK_SLIP_${paymentId}_${Date.now()}.pdf`;
    await fsp.writeFile(path.join(this.slipStorageDir, fileName), pdfBuffer);
    const relativePath = path.join('purchase-expense-bank-slips', fileName);
    await this.paymentRepo.saveBankSlip(paymentId, relativePath);
    return relativePath;
  }

  private async resolveBankSlipTemplateUid(
    bankId: number | null,
  ): Promise<string> {
    if (bankId != null) {
      const assigned =
        await this.bankSlipTemplateRepository.findAssignedTemplate(bankId);
      if (assigned?.template_uid) return String(assigned.template_uid);
    }
    const rows = await this.dataSource.query(
      `SELECT template_uid FROM bank_slip_templates ORDER BY id ASC LIMIT 1`,
    );
    const uid = rows?.[0]?.template_uid;
    if (!uid) throw new BadRequestException('No bank slip template configured');
    return String(uid);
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
        .text('Bank Payment Voucher', { align: 'center' });
      doc.moveDown();
      doc.fontSize(10);
      doc.text(`Voucher No: ${payment.voucher_number ?? '-'}`);
      doc.text(`Invoice No: ${payment.invoice_number ?? '-'}`);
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

  private async resolveFxRate(
    currencyCode: string,
    rateDate: Date,
    localCurrency: string,
  ): Promise<number | null> {
    const code = (currencyCode || localCurrency).toUpperCase();
    if (code === localCurrency.toUpperCase()) return 1;

    const dateStr =
      rateDate instanceof Date
        ? rateDate.toISOString().slice(0, 10)
        : String(rateDate).substring(0, 10);
    const userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';

    const exact = await this.inventoryDataSource.query(
      `
      SELECT COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) = DATE(?)
        AND IFNULL(f.is_delete, 0) = 0 AND IFNULL(f.active_status, 1) = 1
      ORDER BY f.forex_rate_key DESC LIMIT 1
      `,
      [code, dateStr],
    );
    if (exact?.length && Number(exact[0].exchange_rate) > 0) {
      return Number(exact[0].exchange_rate);
    }

    const fallback = await this.inventoryDataSource.query(
      `
      SELECT COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) <= DATE(?)
        AND IFNULL(f.is_delete, 0) = 0 AND IFNULL(f.active_status, 1) = 1
      ORDER BY f.forex_rate_date DESC, f.forex_rate_key DESC LIMIT 1
      `,
      [code, dateStr],
    );
    if (fallback?.length && Number(fallback[0].exchange_rate) > 0) {
      return Number(fallback[0].exchange_rate);
    }
    return null;
  }

  private async resolveDefaultCashLedgerId(): Promise<number | null> {
    const rows = await this.dataSource.query(`
      SELECT id FROM chart_of_accounts
      WHERE UPPER(IFNULL(account_type,'')) IN ('CASH','CASH_AND_BANK')
        OR UPPER(name) LIKE '%CASH%'
      ORDER BY id ASC
      LIMIT 1
    `);
    return rows?.[0]?.id != null ? Number(rows[0].id) : null;
  }
}