import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fsp from 'fs/promises';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import {
  EmployeeExpenseRepository,
  EmployeeExpenseKindDb,
} from '../repositories/employee-expense.repository';
import { BookEmployeeExpenseDto } from '../dto/book-employee-expense.dto';
import { CreateEmployeeExpensePaymentDto } from '../dto/create-employee-expense-payment.dto';
import { VoucherService } from '../../voucher/services/voucher.service';
import { PostingService } from '../../voucher/services/posting.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { MapEmployeeLedgerDto } from '../dto/map-employee-ledger.dto';

export type ExpenseNature = 'FIXED' | 'VARIABLE' | 'MIXED' | 'UNKNOWN';

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v);
const num0 = (v: unknown): number => Number(v ?? 0) || 0;
const flag = (v: unknown): boolean => v === true || Number(v) === 1;
const up = (v: unknown): string => String(v ?? '').trim().toUpperCase();
const dateStr = (v: unknown): string | null => {
  if (!v) return null;
  return v instanceof Date ? v.toISOString() : String(v);
};
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Nature comes from line counts (master-linked = FIXED, free text = VARIABLE). */
function resolveNature(fixedCount: number, variableCount: number): ExpenseNature {
  if (fixedCount > 0 && variableCount > 0) return 'MIXED';
  if (fixedCount > 0) return 'FIXED';
  return 'VARIABLE';
}

/** Rolls line payment modes up to the request: single mode, 'MIXED', or null (no lines/modes). */
function resolvePaymentMode(modes: unknown): string | null {
  const list = String(modes ?? '')
    .split(',')
    .map((m) => m.trim().toUpperCase())
    .filter(Boolean);
  if (list.length === 0) return null;
  return list.length === 1 ? list[0] : 'MIXED';
}

/** Booking fields shared by advances and claims. */
function mapBooking(acc?: any) {
  const expenseJournalEntryId =
    acc?.expense_journal_entry_id != null ? Number(acc.expense_journal_entry_id) : null;
  const expenseBooked = expenseJournalEntryId != null;
  const paymentPosted = acc?.payment_journal_entry_id != null;
  return {
    expenseBooked,
    expenseVoucherNumber: acc?.expense_voucher_number ?? null,
    expenseJournalEntryId,
    expenseBookedAt: dateStr(acc?.expense_booked_at),
    paymentId: acc?.payment_id != null ? Number(acc.payment_id) : null,
    paymentVoucherNumber: acc?.payment_voucher_number ?? null,
    paymentPosted,
    cashPaid: acc?.cash_transaction_id != null,
    cashTransactionId:
      acc?.cash_transaction_id != null ? Number(acc.cash_transaction_id) : null,
    cashPaidAt: dateStr(acc?.cash_paid_at),
    cashPaidAmount: num(acc?.cash_paid_amount),
    cashPaidBy: num(acc?.cash_paid_by),
    accountingStatus: paymentPosted ? 'PAID' : expenseBooked ? 'EXPENSE_BOOKED' : 'NOT_BOOKED',
  };
}

@Injectable()
export class EmployeeExpenseService {
  private readonly logger = new Logger(EmployeeExpenseService.name);
  private readonly voucherStorageDir = path.resolve(
    process.cwd(), 'storage', 'employee-expense-payment-receipt',
  );

  constructor(
    private readonly repo: EmployeeExpenseRepository,
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
    private readonly voucherService: VoucherService,
    private readonly postingService: PostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  private async accountingMap(kind: EmployeeExpenseKindDb, ids: number[]) {
    const [accountingRows, cashRows] = await Promise.all([
      this.repo.findAccountingByIds(kind, ids),
      this.repo.findCashPaymentsByIds(kind, ids),
    ]);
    const result = new Map<number, any>(
      accountingRows.map((row: any) => [Number(row.record_id), row]),
    );

    for (const cashRow of cashRows) {
      const recordId = Number(cashRow.record_id);
      if (!result.get(recordId)?.cash_transaction_id) {
        result.set(recordId, { ...result.get(recordId), ...cashRow });
      }
    }

    return result;
  }

  private async accountingRecord(kind: EmployeeExpenseKindDb, recordId: number) {
    const [accounting, cashPayment] = await Promise.all([
      this.repo.findAccounting(kind, recordId),
      this.repo.findCashPaymentByRecord(kind, recordId),
    ]);
    return { ...accounting, ...cashPayment };
  }

  // ───────────────────────────── Advances ─────────────────────────────

  async getAdvances(companyKey?: number) {
    const rows = await this.repo.findAdvances(companyKey);
    const accMap = await this.accountingMap(
      'ADVANCE',
      rows.map((r) => Number(r.id)),
    );
    return rows
      .filter((r) =>
        Number(r.line_count) === 0 ||
        Number(r.non_cash_count) > 0 ||
        accMap.get(Number(r.id))?.cash_transaction_id != null,
      )
      .map((r) => this.mapAdvance(r, accMap.get(Number(r.id))));
  }

  async getAdvanceDetail(id: number) {
    const [row] = await this.repo.findAdvances(undefined, id);
    if (!row) throw new NotFoundException(`Advance expense ${id} not found`);

    const [lines, acc] = await Promise.all([
      this.repo.findAdvanceLines(id),
      this.accountingRecord('ADVANCE', id),
    ]);
    return {
      ...this.mapAdvance(row, acc),
      lines: lines.map((l) => this.mapAdvanceLine(l)),
    };
  }

  private mapAdvance(r: any, acc?: any) {
    const fixedAmount = num0(r.fixed_amount);
    const variableAmount = num0(r.variable_amount);

    return {
      id: Number(r.id),
      advanceId: r.advance_id ?? null,
      advanceStatus: r.advance_status ?? null,
      approvalStatus: r.approval_status ?? null,
      approvalDate: dateStr(r.approval_date),
      requestedAmount: num(r.requested_amount),
      approvedAmount: num0(r.approved_amount),
      amountUtilised: num0(r.amount_utilised),
      outstandingBalance: num0(r.outstanding_balance),
      currency: r.currency ?? 'BIF',
      companyKey: num(r.company_key),
      createdOn: dateStr(r.date_of_creation),
      departmentId: num(r.department_id),
      employeeId: num(r.employee_id),
      employeeName: r.employee_name ?? null,
      purpose: r.purpose ?? null,
      description: r.description ?? null,
      expenseCategory: r.expense_category ?? null,
      expenseMasterId: num(r.expense_master_id),
      expenseName: r.expense_name ?? null,
      closed: flag(r.closed_flag),
      overdue: flag(r.overdue_flag),
      lineCount: Number(r.line_count ?? 0),
      fixedAmount,
      variableAmount,
      expenseNature: resolveNature(num0(r.fixed_count), num0(r.variable_count)),
      paymentMode: resolvePaymentMode(r.payment_modes),
      ...mapBooking(acc),
    };
  }

  private mapAdvanceLine(l: any) {
    return {
      id: Number(l.id),
      expenseMasterId: num(l.expense_master_id),
      expenseName: l.expense_name ?? null,
      expenseType: up(l.expense_type) || null,
      paymentMode: l.payment_mode ? up(l.payment_mode) : null,
      expenseDate: dateStr(l.expense_date),
      amount: num0(l.amount),
      currency: l.currency ?? null,
      remark: l.remark ?? null,
      attachmentName: l.attachment_name ?? null,
      attachmentPath: l.attachment_path ?? null,
    };
  }

  // ────────────────────────────── Claims ──────────────────────────────

  async getClaims(companyKey?: number) {
    const rows = await this.repo.findClaims(companyKey);
    const accMap = await this.accountingMap(
      'CLAIM',
      rows.map((r) => Number(r.id)),
    );
    return rows
      .filter((r) =>
        Number(r.line_count) === 0 ||
        Number(r.non_cash_count) > 0 ||
        accMap.get(Number(r.id))?.cash_transaction_id != null,
      )
      .map((r) => this.mapClaim(r, accMap.get(Number(r.id))));
  }

  async getClaimDetail(id: number) {
    const [row] = await this.repo.findClaims(undefined, id);
    if (!row) throw new NotFoundException(`Expense claim ${id} not found`);

    const [lines, acc] = await Promise.all([
      this.repo.findClaimLines(id),
      this.accountingRecord('CLAIM', id),
    ]);
    return {
      ...this.mapClaim(row, acc),
      lines: lines.map((l) => this.mapClaimLine(l)),
    };
  }

  private mapClaim(r: any, acc?: any) {
    const fixedAmount = num0(r.fixed_amount);
    const variableAmount = num0(r.variable_amount);

    return {
      id: Number(r.id),
      claimNo: r.claim_no ?? null,
      claimDate: dateStr(r.claim_date),
      status: r.status ?? null,
      purpose: r.purpose ?? null,
      expenseName: r.expense_name ?? null,
      companyKey: num(r.company_key),
      departmentId: num(r.department_id),
      employeeId: num(r.employee_id),
      employeeName: r.employee_name ?? null,
      approvedDate: dateStr(r.approved_date),
      totalClaimAmount: num0(r.total_claim_amount),
      totalApprovedAmount: num0(r.total_approved_amount),
      createdOn: dateStr(r.date_of_creation),
      lineCount: Number(r.line_count ?? 0),
      fixedAmount,
      variableAmount,
      expenseNature: resolveNature(num0(r.fixed_count), num0(r.variable_count)),
      paymentMode: resolvePaymentMode(r.payment_modes),
      ...mapBooking(acc),
    };
  }

  private mapClaimLine(l: any) {
    return {
      id: Number(l.id),
      expenseMasterId: num(l.expense_master_id),
      expenseName: l.expense_name ?? null,
      expenseType: up(l.expense_type) || null,
      paymentMode: l.payment_mode ? up(l.payment_mode) : null,
      expenseCategory: l.expense_category ?? null,
      expenseDate: dateStr(l.expense_date),
      description: l.description ?? null,
      originalCurrency: l.original_currency ?? null,
      amountOriginal: num(l.amount_original_currency),
      amountBif: num0(l.amount_bif),
      approvedAmountBif: num(l.approved_amount_bif),
      receiptAttached: flag(l.receipt_attached),
      attachmentFileName: l.attachment_file_name ?? null,
      attachmentPath: l.attachment_path ?? null,
    };
  }

  // ─────────────────────────── Book Expense ───────────────────────────

  /**
   * Books an approved employee advance / expense claim to the ledger:
   * Dr Expense ledger(s) / Cr Employee payable (or advance) account,
   * as a posted Journal Voucher. Same pattern as DMC / Purchase Expense.
   */
  async bookExpense(dto: BookEmployeeExpenseDto, userId: number, scopeCompanyKey?: number) {
    const kind: EmployeeExpenseKindDb =
      dto.kind === 'advance' ? 'ADVANCE' : 'CLAIM';

    // 1) Source record (company-scoped, must still be approved)
    const src = await this.loadSource(kind, dto.record_id, scopeCompanyKey);
    const expected = src.expected;
    const companyKey = src.companyKey;
    const defaultRef = src.ref;

    // 2) Already booked?
    const existing = await this.repo.findAccounting(kind, dto.record_id);
    if (existing?.expense_journal_entry_id) {
      return {
        success: false,
        already_booked: true,
        message: 'Employee expense already booked',
        kind: dto.kind,
        record_id: dto.record_id,
        journal_entry_id: Number(existing.expense_journal_entry_id),
        voucher_number: existing.expense_voucher_number,
      };
    }

    // 3) Validate lines
    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException('At least two journal lines are required');
    }
    if (expected <= 0) {
      throw new BadRequestException('Approved amount is zero/negative');
    }

    await this.fiscalPeriodService.validateFiscalPeriod(dto.fiscal_period_id);

    const totalDebit = dto.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
    const totalCredit = dto.lines.reduce((s, l) => s + Number(l.credit || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Debit and credit totals must match');
    }
    if (Math.abs(totalDebit - expected) > 0.01) {
      throw new BadRequestException(
        `Journal total must equal approved amount ${expected.toFixed(2)}`,
      );
    }
    await this.assertEmployeeLedger(src.employeeId, dto.lines, 'credit');

    // 4) Create + post the journal voucher
    const journal = await this.voucherService.createManualJournal({
      date: dto.date,
      fiscal_period_id: dto.fiscal_period_id,
      narration: dto.narration,
      reference: dto.reference || defaultRef,
      lines: dto.lines.map((l) => ({
        account_id: l.account_id,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        line_narration: l.line_narration,
      })),
      voucher_type: 'JOURNAL',
    });

    const posted = await this.voucherService.postVoucher(
      journal.voucher_number,
      { user_id: userId },
    );

    // 5) Record the booking
    const queryRunner = this.accountsDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await this.repo.upsertExpenseBooking(
        {
          kind,
          record_id: dto.record_id,
          company_key: companyKey,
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
      message: 'Employee expense booked to ledger. JV created',
      kind: dto.kind,
      record_id: dto.record_id,
      journal_entry_id: Number(posted.journal_id),
      voucher_number: posted.voucher_number,
      expense_booked: true,
    };
  }

  async createPayment(dto: CreateEmployeeExpensePaymentDto, userId: number, companyKey?: number) {
    const kind: EmployeeExpenseKindDb = dto.kind === 'advance' ? 'ADVANCE' : 'CLAIM';
    const src = await this.loadSource(kind, dto.record_id, companyKey);

    const existing = await this.repo.findPaymentByRecord(kind, dto.record_id);
    if (existing) {
      return { success: false, already_exists: true, payment_id: existing.id,
              voucher_number: existing.voucher_number,
              message: 'Payment already exists for this record' };
    }

    const cashPayment = await this.repo.findCashPaymentByRecord(
      kind,
      dto.record_id,
    );
    if (cashPayment) {
      const cashInHandLedger = await this.repo.findCashInHandLedger();
      if (!cashInHandLedger) {
        throw new BadRequestException(
          'A posting Cash in Hand ledger is not configured.',
        );
      }

      const cashLedgerId = Number(cashInHandLedger.id);
      const creditLines = dto.lines.filter(
        (line) => Number(line.credit || 0) > 0,
      );
      if (
        up(dto.payment_mode) !== 'CASH' ||
        Number(dto.ledger_account_id) !== cashLedgerId ||
        creditLines.length === 0 ||
        creditLines.some((line) => Number(line.account_id) !== cashLedgerId)
      ) {
        throw new BadRequestException(
          `This expense was already paid in cash. Use the Cash in Hand ledger (${cashInHandLedger.name}) as the only credit ledger.`,
        );
      }

      if (Math.abs(Number(cashPayment.cash_paid_amount) - src.expected) > 0.01) {
        throw new BadRequestException(
          'Cash-paid amount does not match the approved employee expense amount.',
        );
      }
    }

    // A claim creates a payable (Cr) that the payment clears (Dr), so it must be booked first.
    // An advance is paid directly (Dr Employee Advance / Cr Bank|Cash).
    const acc = await this.repo.findAccounting(kind, dto.record_id);
    if (kind === 'CLAIM' && !acc?.expense_journal_entry_id) {
      throw new BadRequestException('Book the expense claim before creating the payment voucher');
    }

    const localCurrency = await this.resolveLocalCurrency();
    if (src.currency !== localCurrency) {
      throw new BadRequestException(
        `Currency ${src.currency} differs from local ${localCurrency}; FX payment is not supported yet`);
    }
    if (src.expected <= 0) throw new BadRequestException('Approved amount is zero/negative');

    await this.fiscalPeriodService.validateFiscalPeriod(dto.fiscal_period_id);

    const dr = dto.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
    const cr = dto.lines.reduce((s, l) => s + Number(l.credit || 0), 0);
    if (Math.abs(dr - cr) > 0.01) throw new BadRequestException('Debit and credit totals must match');
    if (Math.abs(dr - src.expected) > 0.01) {
      throw new BadRequestException(`Payment total must equal approved amount ${src.expected.toFixed(2)}`);
    }
    if (!dto.lines.some((l) => l.account_id === dto.ledger_account_id && Number(l.credit || 0) > 0)) {
      throw new BadRequestException('Cash/Bank ledger must appear as a credit line');
    }
    await this.assertEmployeeLedger(src.employeeId, dto.lines, 'debit');

    const isCash = up(dto.payment_mode) === 'CASH';
    const voucherType = isCash ? 'CASH_PAYMENT' : 'BANK_PAYMENT';
    const voucherDate = dto.date ?? new Date().toISOString().slice(0, 10);

    // 1) Reserve the payment row (UNIQUE key blocks a concurrent double-pay)
    const qr = this.accountsDataSource.createQueryRunner();
    await qr.connect(); await qr.startTransaction();
    let paymentId: number;
    try {
      paymentId = await this.repo.insertPayment({
        kind, record_id: dto.record_id, employee_id: src.employeeId, company_key: src.companyKey,
        reference_no: dto.reference_no, amount: src.expected, currency_code: src.currency,
        payment_mode: up(dto.payment_mode), ledger_account_id: dto.ledger_account_id,
        narration: dto.narration, fiscal_period_id: dto.fiscal_period_id, created_by: userId,
      }, qr);
      await qr.commitTransaction();
    } catch (e) { await qr.rollbackTransaction(); throw e; }
    finally { await qr.release(); }

    // 2) Create and post the voucher. On failure, remove the draft AND the reservation row.
    let journal: { id: number; voucher_number: string } | undefined;
    try {
      journal = await this.voucherService.createManualJournal({
        date: voucherDate,
        fiscal_period_id: dto.fiscal_period_id,
        narration: dto.narration,
        reference: dto.reference_no || `EMP-PAY-${paymentId}`,
        lines: dto.lines.map((l) => ({
          account_id: l.account_id, debit: Number(l.debit || 0),
          credit: Number(l.credit || 0), line_narration: l.line_narration,
        })),
        voucher_type: voucherType,
      });
      await this.postingService.postJournal(journal.id, userId);
    } catch (e) {
      if (journal?.id) {
        await this.voucherService.deleteVoucher(journal.id).catch((err) =>
          this.logger.warn(`Draft cleanup failed for ${journal!.id}: ${err?.message}`));
      }
      await this.repo.deletePayment(paymentId).catch(() => {});
      throw e;
    }

    // 3) Finalize and link
    const qr2 = this.accountsDataSource.createQueryRunner();
    await qr2.connect(); await qr2.startTransaction();
    try {
      await this.repo.finalizePayment(paymentId, kind, dto.record_id, src.companyKey,
        journal.id, journal.voucher_number, qr2);
      await qr2.commitTransaction();
    } catch (e) {
      await qr2.rollbackTransaction();
      // The JV is already posted, so log loudly for manual reconciliation rather than deleting.
      this.logger.error(`CRITICAL: employee payment ${paymentId} posted as ${journal.voucher_number} but finalize failed`, e);
      throw e;
    } finally { await qr2.release(); }

    return { success: true, message: `Employee expense ${isCash ? 'cash' : 'bank'} payment posted`,
            payment_id: paymentId, journal_entry_id: journal.id,
            voucher_number: journal.voucher_number, voucher_type: voucherType,
            payment_status: 'PAID' };
  }

  async checkPaymentExists(kind: 'advance' | 'claim', recordId: number) {
    const p = await this.repo.findPaymentByRecord(kind === 'advance' ? 'ADVANCE' : 'CLAIM', recordId);
    return { exists: !!p, payment_id: p?.id ?? null };
  }

  async getPayment(id: number) {
    const p = await this.repo.findPaymentById(id);
    if (!p) throw new NotFoundException(`Payment ${id} not found`);
    return p;
  }

    private async loadSource(kind: EmployeeExpenseKindDb, id: number, companyKey?: number) {
    if (kind === 'ADVANCE') {
      const [row] = await this.repo.findAdvances(companyKey, id);
      if (!row) throw new NotFoundException(`Advance expense ${id} not found`);
      return {
        expected: round2(num0(row.approved_amount)),
        companyKey: num(row.company_key),
        employeeId: num(row.employee_id),
        ref: row.advance_id || `ADV-${id}`,
        currency: String(row.currency || 'BIF').toUpperCase(),
      };
    }
    const [row] = await this.repo.findClaims(companyKey, id);
    if (!row) throw new NotFoundException(`Expense claim ${id} not found`);
    return {
      expected: round2(num0(row.total_approved_amount)),
      companyKey: num(row.company_key),
      employeeId: num(row.employee_id),
      ref: row.claim_no || `CLM-${id}`,
      currency: 'BIF', // claim amounts are amount_bif
    };
  }

  private async resolveLocalCurrency(): Promise<string> {
    try {
      const rows = await this.accountsDataSource.query(
        `SELECT default_currency FROM company_fiscal_settings ORDER BY id ASC LIMIT 1`,
      );
      const code = rows?.[0]?.default_currency;
      if (code && String(code).trim()) return String(code).trim().toUpperCase();
    } catch {}
    return 'BIF';
  }

  async generatePaymentVoucherPdf(paymentId: number): Promise<StreamableFile> {
    const payment = await this.repo.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);

    const journalLines = payment.journal_entry_id
      ? await this.repo.findJournalLines(payment.journal_entry_id)
      : [];

    const pdfBuffer = await this.renderVoucherPdf(payment, journalLines);
    await fsp.mkdir(this.voucherStorageDir, { recursive: true });
    await fsp.writeFile(
      path.join(this.voucherStorageDir, `EMP_PAYMENT_${payment.voucher_number ?? payment.id}_${Date.now()}.pdf`),
      pdfBuffer,
    );

    return new StreamableFile(pdfBuffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="Employee_Payment_Voucher_${payment.voucher_number ?? payment.id}.pdf"`,
    });
  }

  private renderVoucherPdf(payment: any, journalLines: any[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(16).text('Employee Expense Payment Voucher', { align: 'center' });
      doc.moveDown();
      doc.fontSize(10);
      doc.text(`Voucher No: ${payment.voucher_number ?? '-'}`);
      doc.text(`Type: ${payment.expense_kind === 'ADVANCE' ? 'Advance' : 'Expense Claim'} #${payment.record_id}`);
      doc.text(`Payment Mode: ${payment.payment_mode ?? '-'}`);
      doc.text(`Date: ${new Date(payment.created_at ?? Date.now()).toLocaleDateString('en-GB')}`);
      doc.text(`Currency: ${payment.currency_code ?? '-'}`);
      doc.text(`Amount: ${Number(payment.amount ?? 0).toFixed(2)}`);
      if (payment.reference_no) doc.text(`Reference: ${payment.reference_no}`);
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
        doc.text(Number(line.debit ?? 0).toFixed(2), colX.debit, y, { width: 65 });
        doc.text(Number(line.credit ?? 0).toFixed(2), colX.credit, y, { width: 65 });
        doc.text(String(line.line_description ?? ''), colX.desc, y, { width: 115 });
        doc.moveDown(0.5);
      }
      doc.end();
    });
  }

    async getEmployeeLedger(employeeKey: number) {
    const l = await this.repo.findEmployeeLedger(employeeKey);
    return {
      mapped: !!l?.id,
      ledger: l?.id ? { id: Number(l.id), code: l.code ?? null, name: l.name ?? null } : null,
    };
  }

  async mapEmployeeLedger(dto: MapEmployeeLedgerDto) {
    const existing = await this.repo.findEmployeeLedger(dto.employee_key);
    if (existing?.id) {
      return {
        success: false,
        already_mapped: true,
        message: 'Employee already has a ledger mapped',
        ledger: { id: Number(existing.id), code: existing.code, name: existing.name },
      };
    }

    const coa = await this.repo.findCoaAccount(dto.coa_account_id);
    if (!coa) throw new BadRequestException(`Account ${dto.coa_account_id} not found`);
    if (Number(coa.is_group) === 1 || !coa.allow_posting) {
      throw new BadRequestException(`[${coa.code}] ${coa.name} is not a posting ledger`);
    }
    const usedBy = await this.repo.findMappingByCoa(dto.coa_account_id);
    if (usedBy) {
      throw new BadRequestException(
        `Account [${coa.code}] is already mapped to employee ${usedBy.employee_key}`,
      );
    }

    try {
      await this.repo.insertEmployeeLedgerMapping(dto.employee_key, dto.coa_account_id);
    } catch (e: any) {
      if (e?.code === 'ER_DUP_ENTRY') {
        const l = await this.repo.findEmployeeLedger(dto.employee_key);
        return { success: false, already_mapped: true, ledger: l };
      }
      throw e;
    }
    return {
      success: true,
      message: 'Employee ledger mapped',
      ledger: { id: Number(coa.id), code: coa.code, name: coa.name },
    };
  }

  /** The employee's ledger must exist and appear on the required side of the voucher. */
  private async assertEmployeeLedger(
    employeeId: number | null,
    lines: Array<{ account_id: number; debit?: number; credit?: number }>,
    side: 'debit' | 'credit',
  ) {
    if (!employeeId) throw new BadRequestException('Employee not found on this record');
    const l = await this.repo.findEmployeeLedger(employeeId);
    if (!l?.id) {
      throw new BadRequestException(
        'Employee ledger is not created/mapped. Create the employee ledger first.',
      );
    }
    const ok = lines.some(
      (x) => Number(x.account_id) === Number(l.id) && Number(x[side] || 0) > 0,
    );
    if (!ok) {
      throw new BadRequestException(
        `Employee ledger [${l.code}] ${l.name} must be a ${side === 'debit' ? 'Dr' : 'Cr'} line`,
      );
    }
  }

    /** Everything the printed voucher needs, in one call. */
  async getPaymentVoucher(id: number) {
    const p = await this.repo.findPaymentById(id);
    if (!p) throw new NotFoundException(`Payment ${id} not found`);

    const kind = p.expense_kind as EmployeeExpenseKindDb;
    const recordId = Number(p.record_id);
    const [src] =
      kind === 'ADVANCE'
        ? await this.repo.findAdvances(undefined, recordId)
        : await this.repo.findClaims(undefined, recordId);
    const lines = p.journal_entry_id ? await this.repo.findJournalLines(p.journal_entry_id) : [];

    return {
      paymentId: Number(p.id),
      voucherNumber: p.voucher_number ?? null,
      kind: kind === 'ADVANCE' ? 'advance' : 'claim',
      recordId,
      refNo: src?.advance_id ?? src?.claim_no ?? null,
      employeeId: num(p.employee_id),
      employeeName: src?.employee_name ?? null,
      expenseName: src?.expense_name ?? null,
      purpose: src?.purpose ?? null,
      paymentMode: p.payment_mode ?? null,
      referenceNo: p.reference_no ?? null,
      amount: num0(p.amount),
      currency: p.currency_code ?? 'BIF',
      narration: p.narration ?? null,
      paymentDate: dateStr(p.created_at),
      lines: lines.map((l: any) => ({
        code: l.code ?? null,
        name: l.name ?? null,
        debit: num0(l.debit),
        credit: num0(l.credit),
      })),
    };
  }
}
