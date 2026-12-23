import {
  BadRequestException,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
  BadGatewayException,
} from '@nestjs/common';
import * as fs from 'fs';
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
import { getBusinessToday } from '../../../../common/date/business-date.util';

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

const csv = (v: string | undefined, fallback: string) =>
  (v?.trim() || fallback).split(',').map((s) => s.trim()).filter(Boolean);

const ATTACHMENT_CATEGORIES = {
  ADVANCE: [...new Set([...csv(process.env.EMP_ADVANCE_DOC_CATEGORY, 'EXPENSE_ADVANCE'), 'EXPENSE_ADVANCE'])],
  CLAIM: [...new Set([...csv(process.env.EMP_CLAIM_DOC_CATEGORY, 'EXPENSE_CLAIM'), 'EXPENSE_CLAIM'])],
};

export interface EmployeeAttachment {
  documentKey: number;
  fileName: string;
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

  private async attachmentMap(kind: EmployeeExpenseKindDb, ids: number[]) {
    const out = new Map<number, EmployeeAttachment[]>();
    try {
      const rows = await this.repo.findAttachments(ATTACHMENT_CATEGORIES[kind], ids);
      for (const r of rows) {
        const recordId = Number(r.transaction_key);
        const documentKey = Number(r.document_key);
        if (!Number.isSafeInteger(recordId) || !Number.isSafeInteger(documentKey)) continue;
        const list = out.get(recordId) ?? [];
        list.push({ documentKey, fileName: String(r.document_name ?? `document-${documentKey}`) });
        out.set(recordId, list);
      }
    } catch (e) {
      this.logger.warn(`Attachment lookup failed for ${kind}: ${(e as Error).message}`);
    }
    return out;
  }


  async downloadAttachment(documentKey: number): Promise<StreamableFile> {
    const categories = [
      ...ATTACHMENT_CATEGORIES.ADVANCE,
      ...ATTACHMENT_CATEGORIES.CLAIM,
    ];

    // 1. Fetch document details from database
    const doc = await this.repo.findAttachmentFile(
      categories,
      documentKey,
    );

    if (!doc) {
      throw new NotFoundException('Attachment not found.');
    }

    // 2. Validate document filename
    const fileName = path.basename(
      String(doc.document_name ?? '').replace(/[\\/]/g, path.sep),
    );

    if (!fileName || fileName === '.' || fileName === '..') {
      throw new BadRequestException(
        'Attachment has no valid file name.',
      );
    }

    // 3. Read stored document path
    const storedPath = String(doc.file_path ?? '')
      .trim()
      .replace(/\\/g, '/');

    if (!storedPath) {
      throw new NotFoundException(
        'Attachment file path is empty.',
      );
    }

    // 4. Read Tomcat base URL from environment
    const tomcatBaseUrl = process.env.TOMCAT_DOCUMENT_BASE_URL?.trim();

    if (!tomcatBaseUrl) {
      throw new InternalServerErrorException(
        'TOMCAT_DOCUMENT_BASE_URL is not configured.',
      );
    }

    let documentUrl: URL;

    try {
      const baseUrl = new URL(tomcatBaseUrl);

      if (!['http:', 'https:'].includes(baseUrl.protocol)) {
        throw new Error('Invalid URL protocol.');
      }

      // Expected filesystem root:
      // /var/lib/tomcat9/webapps
      //
      // Database path:
      // /var/lib/tomcat9/webapps/uploads/alchem/EXPENSE_CLAIM
      //
      // Public URL:
      // http://alchem.tejgroup.in:8085/uploads/alchem/EXPENSE_CLAIM/file.pdf

      const webappsRoot = '/var/lib/tomcat9/webapps';

      let relativeWebPath: string;

      if (storedPath.startsWith(`${webappsRoot}/`)) {
        // Convert absolute filesystem path to web application path.
        relativeWebPath = storedPath.substring(webappsRoot.length);
      } else if (storedPath.startsWith('/uploads/')) {
        // Already stored as a web application path.
        relativeWebPath = storedPath;
      } else {
        throw new BadRequestException(
          `Unsupported attachment path: ${storedPath}`,
        );
      }

      // Remove duplicate slashes and validate path segments.
      const directorySegments = relativeWebPath
        .split('/')
        .filter(Boolean);

      if (
        directorySegments.some(
          (segment) => segment === '.' || segment === '..',
        )
      ) {
        throw new BadRequestException(
          'Invalid attachment path.',
        );
      }

      // Encode individual URL segments.
      const encodedPath = [
        ...directorySegments,
        fileName,
      ]
        .map((segment) => encodeURIComponent(segment))
        .join('/');

      // Preserve the configured application base path.
      const basePath = baseUrl.pathname.replace(/\/+$/, '');

      documentUrl = new URL(
        `${basePath}/${encodedPath}`,
        baseUrl.origin,
      );

    } catch (error) {
      if (
        error instanceof BadRequestException
      ) {
        throw error;
      }

      this.logger.error(
        `Failed to construct document URL for ${documentKey}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      throw new InternalServerErrorException(
        'Unable to construct the Tomcat document URL.',
      );
    }

    // 5. Log final URL for debugging
    this.logger.log(
      `Downloading employee expense attachment ${documentKey}`,
    );

    this.logger.debug(
      `Tomcat document URL: ${documentUrl.toString()}`,
    );

    // 6. Fetch file from Tomcat
    let response: Response;

    try {
      response = await fetch(documentUrl.toString());
    } catch (error) {
      this.logger.error(
        `Tomcat connection failed for document ${documentKey}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      throw new BadGatewayException(
        'Unable to connect to the Tomcat document server.',
      );
    }

    // 7. Handle Tomcat response
    if (response.status === 404) {
      throw new NotFoundException(
        `Document ${documentKey} was not found on the Tomcat server.`,
      );
    }

    if (!response.ok) {
      this.logger.error(
        `Tomcat returned HTTP ${response.status} for document ${documentKey}`,
      );

      throw new BadGatewayException(
        `Tomcat document server returned HTTP ${response.status}.`,
      );
    }

    // 8. Read file content
    const fileBuffer = Buffer.from(
      await response.arrayBuffer(),
    );

    if (!fileBuffer.length) {
      throw new NotFoundException(
        'The attachment file is empty.',
      );
    }

    // 9. Return downloadable file
    return new StreamableFile(fileBuffer, {
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      type:
        response.headers.get('content-type') ||
        'application/octet-stream',
    });
  }

  private async updateHrmsPaymentStatusAfterCommit(
    kind: EmployeeExpenseKindDb,
    recordId: number,
    status: 'PROCESSING' | 'PAID',
  ): Promise<void> {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await this.repo.updateHrmsPaymentStatus(kind, recordId, status);
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (attempt === maxAttempts) {
          this.logger.error(
            `HRMS payment status reconciliation required for ${kind}-${recordId}: ` +
              `could not set ${status} after ${maxAttempts} attempts (${message})`,
            error instanceof Error ? error.stack : undefined,
          );
          throw new InternalServerErrorException(
            `Accounts transaction committed, but HRMS payment status could not be set to ${status}. Reconciliation is required.`,
          );
        }

        this.logger.warn(
          `HRMS payment status update failed for ${kind}-${recordId} ` +
            `(attempt ${attempt}/${maxAttempts}): ${message}; retrying`,
        );
        await new Promise<void>((resolve) => setTimeout(resolve, attempt * 250));
      }
    }
  }

  // ───────────────────────────── Advances ─────────────────────────────
  async getAdvances(companyKey?: number) {
    const rows = await this.repo.findAdvances(companyKey);
    const ids = rows.map((r) => Number(r.id));
    const lineRefs = await this.repo.findAdvanceLineReferences(ids);
    const documentTransactionIds = [
      ...ids,
      ...lineRefs.map((line: any) => Number(line.id)),
    ];

    const [accMap, attMap] = await Promise.all([
      this.accountingMap('ADVANCE', ids),
      this.attachmentMap('ADVANCE', documentTransactionIds),
    ]);

    const lineIdsByAdvance = new Map<number, number[]>();
    for (const line of lineRefs) {
      const advanceId = Number(line.expense_advance_id);
      const list = lineIdsByAdvance.get(advanceId) ?? [];
      list.push(Number(line.id));
      lineIdsByAdvance.set(advanceId, list);
    }

    return rows.map((r) => {
      const advanceId = Number(r.id);
      const attachments = [
        ...(attMap.get(advanceId) ?? []),
        ...(lineIdsByAdvance.get(advanceId) ?? []).flatMap(
          (lineId) => attMap.get(lineId) ?? [],
        ),
      ];
      return this.mapAdvance(r, accMap.get(advanceId), attachments);
    });
  }

  async getAdvanceDetail(id: number) {
    const [row] = await this.repo.findAdvances(undefined, id);
    if (!row) throw new NotFoundException(`Advance expense ${id} not found`);

    const [lines, acc, advanceAttachmentMap] = await Promise.all([
      this.repo.findAdvanceLines(id),
      this.accountingRecord('ADVANCE', id),
      this.attachmentMap('ADVANCE', [id]),
    ]);

    // Advance documents are stored against expense_advance_line_item.id
    // in documents.transaction_key, not against expense_advance_request.id.
    const lineIds = lines
      .map((line: any) => Number(line.id))
      .filter(Number.isSafeInteger);
    const lineAttachmentMap = await this.attachmentMap('ADVANCE', lineIds);
    const lineAttachments = lines.flatMap(
      (line: any) => lineAttachmentMap.get(Number(line.id)) ?? [],
    );
    const advanceAttachments = [
      ...(advanceAttachmentMap.get(id) ?? []),
      ...lineAttachments,
    ];

    return {
      ...this.mapAdvance(row, acc, advanceAttachments),
      lines: lines.map((line: any) =>
        this.mapAdvanceLine(line, lineAttachmentMap.get(Number(line.id)) ?? []),
      ),
    };
  }

  private mapAdvance(r: any, acc?: any, attachments: EmployeeAttachment[] = []) {
    const fixedAmount = num0(r.fixed_amount);
    const variableAmount = num0(r.variable_amount);

    return {
      id: Number(r.id),
      advanceId: r.advance_id ?? null,
      advanceStatus: r.advance_status ?? null,
      paymentStatus: r.payment_status ?? 'PENDING',
      // Independent operational status set by the Cashier module.
      cashierStatus: up(r.payment_status) === 'PAID' ? 'PAID' : 'PENDING',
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
      attachments,
      ...mapBooking(acc),
    };
  }

  private mapAdvanceLine(l: any, attachments: EmployeeAttachment[] = []) {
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
      attachmentName: l.attachment_name ?? attachments[0]?.fileName ?? null,
      attachmentPath: l.attachment_path ?? null,
      attachments,
    };
  }

  // ────────────────────────────── Claims ──────────────────────────────

  async getClaims(companyKey?: number) {
    const rows = await this.repo.findClaims(companyKey);
    const ids = rows.map((r) => Number(r.id));
    const lineRefs = await this.repo.findClaimLineReferences(ids);
    const documentTransactionIds = [
      ...ids,
      ...lineRefs.map((line: any) => Number(line.id)),
    ];
    const [accMap, attMap] = await Promise.all([
      this.accountingMap('CLAIM', ids),
      this.attachmentMap('CLAIM', documentTransactionIds),
    ]);
    const lineIdsByClaim = new Map<number, number[]>();
    for (const line of lineRefs) {
      const claimId = Number(line.expense_claim_id);
      const list = lineIdsByClaim.get(claimId) ?? [];
      list.push(Number(line.id));
      lineIdsByClaim.set(claimId, list);
    }

    return rows.map((r) => {
      const claimId = Number(r.id);
      const attachments = [
        ...(attMap.get(claimId) ?? []),
        ...(lineIdsByClaim.get(claimId) ?? []).flatMap(
          (lineId) => attMap.get(lineId) ?? [],
        ),
      ];
      return this.mapClaim(r, accMap.get(claimId), attachments);
    });
  }

  async getClaimDetail(id: number) {
    const [row] = await this.repo.findClaims(undefined, id);
    if (!row) throw new NotFoundException(`Expense claim ${id} not found`);

    const [lines, acc, claimAttachmentMap] = await Promise.all([
      this.repo.findClaimLines(id),
      this.accountingRecord('CLAIM', id),
      this.attachmentMap('CLAIM', [id]),
    ]);

    // Expense Claim documents are commonly stored against expense_line_item.id
    // in documents.transaction_key, not against expense_claim.id.
    const lineIds = lines.map((line: any) => Number(line.id)).filter(Number.isSafeInteger);
    const lineAttachmentMap = await this.attachmentMap('CLAIM', lineIds);
    const lineAttachments = lines.flatMap(
      (line: any) => lineAttachmentMap.get(Number(line.id)) ?? [],
    );
    const claimAttachments = [
      ...(claimAttachmentMap.get(id) ?? []),
      ...lineAttachments,
    ];

    return {
      ...this.mapClaim(row, acc, claimAttachments),
      lines: lines.map((line: any) =>
        this.mapClaimLine(line, lineAttachmentMap.get(Number(line.id)) ?? []),
      ),
    };
  }

  private mapClaim(r: any, acc?: any, attachments: EmployeeAttachment[] = []) {
    const fixedAmount = num0(r.fixed_amount);
    const variableAmount = num0(r.variable_amount);

    return {
      id: Number(r.id),
      claimNo: r.claim_no ?? null,
      claimDate: dateStr(r.claim_date),
      status: r.status ?? null,
      paymentStatus: r.payment_status ?? 'PENDING',
      // Independent operational status set by the Cashier module.
      cashierStatus: up(r.payment_status) === 'PAID' ? 'PAID' : 'PENDING',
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
      attachments,
      ...mapBooking(acc),
    };
  }

  private mapClaimLine(l: any, attachments: EmployeeAttachment[] = []) {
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
      attachmentFileName: l.attachment_file_name ?? attachments[0]?.fileName ?? null,
      attachmentPath: l.attachment_path ?? null,
      attachments,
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
      const paymentFinalized =
        existing.payment_journal_entry_id != null ||
        existing.cash_transaction_id != null;
      await this.updateHrmsPaymentStatusAfterCommit(
        kind,
        dto.record_id,
        paymentFinalized ? 'PAID' : 'PROCESSING',
      );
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

    // A claim may be paid directly through a Payment Voucher without a prior Expense JV.
    // If that direct Payment Voucher is already posted, do not create a second Expense JV
    // afterwards because it could duplicate the expense recognition.
    const existingPayment = await this.repo.findPaymentByRecord(kind, dto.record_id);
    if (kind === 'CLAIM' && existingPayment?.journal_entry_id) {
      throw new BadRequestException(
        `Payment Voucher ${existingPayment.voucher_number || existingPayment.id} is already posted directly. A separate Expense Journal Voucher is not required.`,
      );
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

    // 6) Update HRMS payment status after successful Expense JV booking
    await this.updateHrmsPaymentStatusAfterCommit(
      kind,
      dto.record_id,
      'PROCESSING',
    );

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
      if (Number(existing.is_posted) === 1 && existing.journal_entry_id != null) {
        await this.updateHrmsPaymentStatusAfterCommit(
          kind,
          dto.record_id,
          'PAID',
        );
      }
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

    // Claims can be paid directly: when no Expense JV exists, the Payment Voucher
    // should debit the appropriate expense ledger and credit the selected bank/cash ledger.
    // When an Expense JV already exists, the Payment Voucher normally clears Employee Payable.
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

    const isCash = up(dto.payment_mode) === 'CASH';
    const voucherType = isCash ? 'CASH_PAYMENT' : 'BANK_PAYMENT';
    const voucherDate = dto.date ?? getBusinessToday();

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
      await this.repo.finalizePayment(
        paymentId,
        kind,
        dto.record_id,
        src.companyKey,
        journal.id,
        journal.voucher_number,
        qr2,
      );
      await qr2.commitTransaction();
    } catch (e) {
      await qr2.rollbackTransaction();
      // The JV is already posted, so log loudly for manual reconciliation rather than deleting.
      this.logger.error(`CRITICAL: employee payment ${paymentId} posted as ${journal.voucher_number} but finalize failed`, e);
      throw e;
    } finally { await qr2.release(); }
    await this.updateHrmsPaymentStatusAfterCommit(
      kind,
      dto.record_id,
      'PAID',
    );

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

