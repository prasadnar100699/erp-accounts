// src/modules/accounting/sales-credit-note/services/credit-note-sync.service.ts
import {
  Injectable,
  Inject,
  forwardRef,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { CreditNoteRefundService } from './credit-note-refund.service';

import { CreditNoteRepository } from '../repositories/credit-note.repository';
import { PostCreditNoteDto } from '../dto/credit-note-post.dto';

import { ARInvoiceStateRepository } from '../../ar/repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../../ar/repositories/ar-debtor-account.repository';
import { ARLedgerRepository } from '../../ar/repositories/ar-ledger.repository';
import { ARUnallocatedBalanceRepository } from '../../ar/repositories/ar-unallocated-balance.repository';
import { BalanceType } from '../../entities/ar-unallocated-balance.entity';

import { SalesRepository } from '../../sync/repositories/sales.repository';

// NOTE: EventPostingService / PostingContext are gone from this file.
// Credit notes no longer post through the event-mapping engine
// (there is no more "SALES_CREDIT_NOTE" event-code mapping lookup) —
// every debit/credit line now comes straight from the caller.
import { PostingService } from '../../voucher/services/posting.service';

// Treat accounting dates as calendar dates, not timezone-bearing timestamps.
// Noon UTC keeps Date serialization stable when the journal service persists YYYY-MM-DD.
const toDateOnly = (value: any): string => {
  if (!value) return '';
  // MySQL DATE columns are calendar dates. Preserve their literal YYYY-MM-DD
  // value; never convert a date-only value through the server's local timezone.
  if (typeof value === 'string') {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    return match?.[1] ?? '';
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const p = (n: number) => String(n).padStart(2, '0');
    // Date objects returned for SQL DATE values represent midnight UTC.
    return `${value.getUTCFullYear()}-${p(value.getUTCMonth() + 1)}-${p(value.getUTCDate())}`;
  }
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? '';
};

const dateOnlyAsDate = (value: any): Date => {
  const date = toDateOnly(value);
  if (!date) {
    throw new Error('Sales credit note has no valid credit_note_date; refusing to create a journal with an incorrect date.');
  }
  // Noon UTC prevents timezone conversion from changing the SQL calendar date.
  return new Date(`${date}T12:00:00.000Z`);
};

export type CreditNotePaymentCategory = 'MANAGE_OUTSTANDING' | 'DIRECT_PAYMENT';

export interface CreditNoteSyncResult {
  creditNoteId: number;
  creditNoteNo: string | null;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
  journalEntryId?: number | null;
  appliedToInvoice?: number;
  excessToOnAccount?: number;
  paymentCategory?: CreditNotePaymentCategory;
  refundId?: number;
  refundStatus?: 'PENDING' | 'PAID';
  error?: string;
}

export interface InvoiceVoucherStatus {
  exists: boolean;
  is_posted: boolean;
  voucher_number: string | null;
  voucher_date: string | null;
  narration: string | null;
  journal_id: number | null;
  posted_at: string | null;
  // NEW
  lines?: Array<{
    account_id: number;
    account_code: string | null;
    account_name: string | null;
    debit: number;
    credit: number;
    description: string | null;
  }>;
}

// NEW — shape returned to the UI describing whether/how the source sales
// invoice has been posted to accounting, so the credit-note screen can
// show "Invoice voucher SV-000482-2026 — Posted" (or block posting).
export interface InvoiceVoucherStatus {
  exists: boolean;
  is_posted: boolean;
  voucher_number: string | null;
  journal_id: number | null;
  posted_at: string | null;
}

// TODO: confirm these are the exact reference_type strings used when the
// sales-invoice flow posts its own voucher. Inferred from the
// accounting_event table (event_code column): SALES_INVOICE / CASH_SALES_INVOICE.
const INVOICE_REFERENCE_TYPES = ['SALES_INVOICE', 'CASH_SALES_INVOICE'] as const;

@Injectable()
export class CreditNoteSyncService {
  private readonly logger = new Logger(CreditNoteSyncService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly creditNoteRepository: CreditNoteRepository,

    private readonly invoiceStateRepository: ARInvoiceStateRepository,
    private readonly debtorRepository: ARDebtorAccountRepository,
    private readonly ledgerRepository: ARLedgerRepository,
    private readonly unallocatedRepository: ARUnallocatedBalanceRepository,

    private readonly salesRepository: SalesRepository,
    private readonly postingService: PostingService,
    @Inject(forwardRef(() => CreditNoteRefundService))
    private readonly refundService: CreditNoteRefundService,
  ) {}

  // ==================== PREVIEW (read-only, suggestion only) ====================

  /**
   * Returns SUGGESTED entries only. Nothing here is binding — the user
   * reviews/edits these in the Accounting Entry modal, and whatever they
   * submit to POST /:id/post is what actually gets posted. This method
   * must never be treated as the source of truth for what gets journaled.
   */
  public async getAccountingPreview(creditNoteId: number) {
    const note = await this.creditNoteRepository.findById(creditNoteId);
    if (!note) throw new NotFoundException(`Credit note ${creditNoteId} not found`);

    // Accounting preview is an actionable workflow entry point. Apply the
    // same source-invoice gate as final posting, including direct API calls.
    await this.requireInvoiceVoucherForPosting(note);

    const totalAmount = Number(note.total_amount ?? 0);
    const discount = Number(note.discount_amount ?? 0);
    const taxAmount = Number(note.tax_amount ?? 0);
    const finalAmount = Number(note.final_amount ?? 0);
    const revenueAmount = totalAmount + discount;

    // "Manage Outstanding" | "Direct Payment" (null falls back to Manage Outstanding)
    const category = this.resolveCategory(note.payment_mode_category);
    const isDirect = category === 'DIRECT_PAYMENT';

    let outstandingOnInvoice: number | null = null;
    if (note.sales_invoice_id) {
      const invoiceState = await this.invoiceStateRepository.findByInvoice(
        Number(note.sales_invoice_id),
      );
      outstandingOnInvoice = invoiceState ? Number(invoiceState.outstanding_amount || 0) : 0;
    }

    const appliedToInvoice =
      outstandingOnInvoice !== null ? Math.min(finalAmount, outstandingOnInvoice) : finalAmount;
    const excessToOnAccount = finalAmount - appliedToInvoice;

    const invoiceVoucher = await this.getInvoiceVoucherStatus(
      note.sales_invoice_id != null ? Number(note.sales_invoice_id) : null,
    );

    const accountingPreview: Array<{
      entry_type: 'DEBIT' | 'CREDIT';
      account: string;
      account_code: string | null;
      account_id: number | null;
      amount: number;
      description: string;
    }> = [];

    const invoiceLines = invoiceVoucher?.lines ?? [];

    // ── Resolve which real invoice-voucher line is which ROLE — by matching
    // its amount against the INVOICE's own header figures (sales_head), never
    // by reading account_name / account_code text. This is unaffected by
    // renaming or recoding any account in the COA.
    type InvLine = (typeof invoiceLines)[number];
    const usedIndexes = new Set<number>();
    const TOL = 0.01;

    const findLineIndex = (target: number, direction: 'DEBIT' | 'CREDIT'): number => {
      if (target <= 0) return -1;
      for (let i = 0; i < invoiceLines.length; i++) {
        if (usedIndexes.has(i)) continue;
        const l = invoiceLines[i];
        const debit = Number(l.debit || 0);
        const credit = Number(l.credit || 0);
        if (direction === 'DEBIT' && !(debit > 0 && Math.abs(debit - target) < TOL)) continue;
        if (direction === 'CREDIT' && !(credit > 0 && Math.abs(credit - target) < TOL)) continue;
        return i;
      }
      return -1;
    };

    let customerOrCashLine: InvLine | null = null;
    let discountLine: InvLine | null = null;
    let salesLine: InvLine | null = null;
    let taxLine: InvLine | null = null;
    let cogsLine: InvLine | null = null;
    let stockLine: InvLine | null = null;

    let invRevenue = 0;
    let invoiceCogsAmount = 0;

    if (note.sales_invoice_id) {
      const invoiceId = Number(note.sales_invoice_id);
      const [invoiceDetails, invoiceDiscount] = await Promise.all([
        this.salesRepository.getInvoiceDetails(invoiceId),
        this.salesRepository.getInvoiceDiscount(invoiceId),
      ]);

      if (invoiceDetails) {
        const invCashOrCustomer = Number(invoiceDetails.total_amount ?? 0); // final_total
        const invTax = Number(invoiceDetails.tax_amount ?? 0);
        const invDiscount = Number(invoiceDiscount ?? 0);
        invRevenue = invCashOrCustomer + invDiscount;

        const cashIdx = findLineIndex(invCashOrCustomer, 'DEBIT');
        if (cashIdx >= 0) {
          customerOrCashLine = invoiceLines[cashIdx];
          usedIndexes.add(cashIdx);
        }

        if (invDiscount > 0) {
          const discIdx = findLineIndex(invDiscount, 'DEBIT');
          if (discIdx >= 0) {
            discountLine = invoiceLines[discIdx];
            usedIndexes.add(discIdx);
          }
        }

        const salesIdx = findLineIndex(invRevenue, 'CREDIT');
        if (salesIdx >= 0) {
          salesLine = invoiceLines[salesIdx];
          usedIndexes.add(salesIdx);
        }

        if (invTax > 0) {
          let taxIdx = findLineIndex(invTax, 'CREDIT');
          if (taxIdx < 0) taxIdx = findLineIndex(invTax, 'DEBIT');
          if (taxIdx >= 0) {
            taxLine = invoiceLines[taxIdx];
            usedIndexes.add(taxIdx);
          }
        }
      }

      // ── Identify COGS ↔ Stock-in-Hand pair from remaining unused lines ──
      // We never look at account names/codes. We only look for a balanced
      // DEBIT/CREDIT pair that was not already claimed by the revenue-side
      // matching above. This is the classic perpetual-inventory movement.
      for (let i = 0; i < invoiceLines.length; i++) {
        if (usedIndexes.has(i)) continue;
        const a = invoiceLines[i];
        const aDebit = Number(a.debit || 0);
        const aCredit = Number(a.credit || 0);

        for (let j = i + 1; j < invoiceLines.length; j++) {
          if (usedIndexes.has(j)) continue;
          const b = invoiceLines[j];
          const bDebit = Number(b.debit || 0);
          const bCredit = Number(b.credit || 0);

          // Case 1: a is Debit X, b is Credit X  →  a = COGS, b = Stock
          if (aDebit > 0 && Math.abs(aDebit - bCredit) < TOL) {
            cogsLine = a;
            stockLine = b;
            invoiceCogsAmount = aDebit;
            usedIndexes.add(i);
            usedIndexes.add(j);
            break;
          }

          // Case 2: a is Credit X, b is Debit X  →  a = Stock, b = COGS
          if (aCredit > 0 && Math.abs(aCredit - bDebit) < TOL) {
            stockLine = a;
            cogsLine = b;
            invoiceCogsAmount = aCredit;
            usedIndexes.add(i);
            usedIndexes.add(j);
            break;
          }
        }
        if (cogsLine) break;
      }
    }

    const labelFor = (line: InvLine | null, fallback: string): string =>
      line
        ? `${line.account_code ?? ''} - ${line.account_name ?? ''}`.replace(/^ - | - $/g, '').trim() ||
          fallback
        : fallback;

    // 1. CREDIT — amount owed back to the customer (post-discount, incl. tax).
    //    Manage Outstanding: reduces what the customer owes.
    //    Direct Payment:     creates a payable to the customer, cleared by the refund payment.
    accountingPreview.push({
      entry_type: 'CREDIT',
      account: labelFor(
        customerOrCashLine,
        note.client_name ? `Customer – ${note.client_name}` : 'Customer / Accounts Receivable',
      ),
      account_code: customerOrCashLine?.account_code ?? null,
      account_id: customerOrCashLine?.account_id ?? null,
      amount: finalAmount,
      description: isDirect
        ? note.client_name
          ? `Amount to be refunded to ${note.client_name}`
          : 'Amount to be refunded to customer'
        : note.client_name
          ? `Reduces amount owed by ${note.client_name}`
          : 'Reduces amount owed by customer',
    });

    // 2. CREDIT — discount reversal, only if a discount was actually applied
    if (discount > 0) {
      accountingPreview.push({
        entry_type: 'CREDIT',
        account: labelFor(discountLine, 'Discount Allowed'),
        account_code: discountLine?.account_code ?? null,
        account_id: discountLine?.account_id ?? null,
        amount: discount,
        description: 'Reverse Discount Allowed',
      });
    }

    // 3. DEBIT — gross sales value being reversed
    accountingPreview.push({
      entry_type: 'DEBIT',
      account: labelFor(salesLine, 'Sales Account'),
      account_code: salesLine?.account_code ?? null,
      account_id: salesLine?.account_id ?? null,
      amount: revenueAmount,
      description: `Reverse sales on invoice ${note.sales_invoice_no ?? note.sales_invoice_id ?? 'N/A'}`,
    });

    // 4. DEBIT — tax reversal, only if tax was actually applied
    if (taxAmount > 0) {
      accountingPreview.push({
        entry_type: 'DEBIT',
        account: labelFor(taxLine, 'Output Tax'),
        account_code: taxLine?.account_code ?? null,
        account_id: taxLine?.account_id ?? null,
        amount: taxAmount,
        description: 'Reverse Output Tax',
      });
    }

    // 5 & 6. Reverse inventory movement (perpetual system)
    // Only when we successfully identified a COGS ↔ Stock pair on the
    // original invoice voucher. Amount is scaled by the same revenue ratio
    // used for the sales reversal so partial credit notes stay proportional.
    if (cogsLine && stockLine && invoiceCogsAmount > 0 && invRevenue > 0) {
      const cogsRatio = revenueAmount / invRevenue;
      const creditNoteCogs = Math.round(invoiceCogsAmount * cogsRatio * 100) / 100;

      if (creditNoteCogs > 0) {
        // Debit Stock-in-Hand → restore goods to inventory
        accountingPreview.push({
          entry_type: 'DEBIT',
          account: labelFor(stockLine, 'Stock-in-Hand'),
          account_code: stockLine.account_code ?? null,
          account_id: stockLine.account_id ?? null,
          amount: creditNoteCogs,
          description: `Restore stock for credit note ${note.credit_note_no ?? creditNoteId}`,
        });

        // Credit COGS → reverse the cost previously expensed
        accountingPreview.push({
          entry_type: 'CREDIT',
          account: labelFor(cogsLine, 'Cost of Goods Sold'),
          account_code: cogsLine.account_code ?? null,
          account_id: cogsLine.account_id ?? null,
          amount: creditNoteCogs,
          description: `Reverse COGS on invoice ${note.sales_invoice_no ?? note.sales_invoice_id ?? 'N/A'}`,
        });
      }
    }

    const totalDebit = accountingPreview
      .filter((l) => l.entry_type === 'DEBIT')
      .reduce((s, l) => s + l.amount, 0);
    const totalCredit = accountingPreview
      .filter((l) => l.entry_type === 'CREDIT')
      .reduce((s, l) => s + l.amount, 0);

    // Direct Payment never touches the invoice's outstanding; the money goes back to the client.
    const allocation = isDirect
      ? {
          outstanding_on_invoice: outstandingOnInvoice,
          applied_to_invoice: 0,
          excess_to_on_account: 0,
          refund_amount: finalAmount,
        }
      : {
          outstanding_on_invoice: outstandingOnInvoice,
          applied_to_invoice: appliedToInvoice,
          excess_to_on_account: excessToOnAccount,
          refund_amount: 0,
        };

    return {
      credit_note: {
        credit_note_id: note.credit_note_id,
        credit_note_no: note.credit_note_no,
        credit_note_date: note.credit_note_date,
        sales_invoice_no: note.sales_invoice_no,
        sales_invoice_id: note.sales_invoice_id,
        client_id: note.client_id,
        client_name: note.client_name,
        total_amount: totalAmount,
        tax_amount: taxAmount,
        discount_amount: discount,
        final_amount: finalAmount,
        approval_status: note.approval_status,
        return_reason: note.return_reason,
        posting_status: note.accounting_posted ? 'POSTED' : 'PENDING',
        payment_mode_category: category, // 'MANAGE_OUTSTANDING' | 'DIRECT_PAYMENT'
      },
      invoice_voucher: invoiceVoucher,
      allocation,
      accountingPreview,
      totals: {
        totalDebit,
        totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
      },
    };
  }

  // ==================== LISTING ====================

  public async getPendingCreditNotes(params: any = {}) {
    return this.creditNoteRepository.getPendingCreditNotes(params);
  }

  public async getPendingCount(): Promise<number> {
    return this.creditNoteRepository.getPendingCount();
  }

  // ==================== SYNC / POSTING (manual, line-driven) ====================

  /**
   * Posts EXACTLY the lines supplied in `payload.lines`. There is no
   * automatic derivation of entries from an event/event-mapping table —
   * the caller (Accounting Entry modal) is the source of truth for what
   * gets journaled. This method only:
   *  - validates the credit note is postable (approved, not already posted)
   *  - validates the supplied lines are structurally sound and balanced
   *  - enforces that the source invoice already has a posted voucher
   *  - creates the journal entry from those lines
   *  - runs the same AR side effects as before (apply to invoice / on-account)
   */
  public async syncCreditNote(
    creditNoteId: number,
    payload: PostCreditNoteDto,
    actor?: { id: number; name: string },
  ): Promise<CreditNoteSyncResult> {
    this.logger.log(`Initiating accounting sync for Credit Note ID: ${creditNoteId}`);

    const queryRunner: QueryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const note = await this.creditNoteRepository.findById(creditNoteId);
      if (!note) throw new NotFoundException(`Credit note ${creditNoteId} not found`);

      this.validateCreditNote(note);
      this.validatePostingLines(payload);

      const category = this.resolveCategory(note.payment_mode_category);
      const invoiceVoucher = await this.requireInvoiceVoucherForPosting(note);
      const finalAmount = Number(note.final_amount ?? 0);
      const companyKey = note.company_key != null ? String(note.company_key) : undefined;

      const deferPosting =
        category === 'DIRECT_PAYMENT' &&
        payload.refund?.cashier_payee === true;

      // Sales Credit Note + Cashier Payee: do not create any journal header
      // or journal lines until the Cashier confirms payment.
      const journalEntryId = deferPosting
        ? null
        : await this.createManualJournalEntry(
            note,
            payload,
            invoiceVoucher,
            queryRunner,
            false,
          );

      let appliedToInvoice = 0;
      let excessToOnAccount = 0;
      let refundId: number | undefined;
      let refundStatus: 'PENDING' | 'PAID' | undefined;

      if (category === 'DIRECT_PAYMENT') {
        // ── Direct Payment: company pays the client. Invoice outstanding is NOT changed. ──
        const refund = await this.refundService.createFromCreditNote(
          {
            note,
            refund: payload.refund,
            lines: payload.lines,
            cnJournalId: journalEntryId,
            pendingJournalLines: payload.lines,
            pendingJournalDate: dateOnlyAsDate(note.credit_note_date),
            pendingJournalNarration: payload.narration,
            pendingReferenceNo: payload.reference?.trim() || note.credit_note_no || '',
            entryDate: dateOnlyAsDate(note.credit_note_date),
            actorId: actor?.id,
            actorName: actor?.name ?? 'system',
          },
          queryRunner,
        );
        refundId = refund.refundId;
        refundStatus = refund.status;

        // Direct Payment is a payable until settlement. Do not touch the AR
        // sub-ledger while the refund is pending; both CN/refund entries are
        // written together only when the payment is successfully recorded.
      } else if (note.sales_invoice_id) {
        // ── Manage Outstanding: reduce the client's outstanding (existing behaviour) ──
        const r = await this.applyCreditToInvoice(
          Number(note.sales_invoice_id), Number(note.client_id), companyKey,
          finalAmount, note, journalEntryId!, queryRunner,
        );
        appliedToInvoice = r.appliedToInvoice;
        excessToOnAccount = r.excess;
      } else {
        this.logger.warn(`[CREDIT NOTE] ${creditNoteId} has no sales_invoice_id — posting full amount as ON_ACCOUNT credit.`);
        await this.creditToOnAccount(Number(note.client_id), companyKey, finalAmount, note, queryRunner);
        excessToOnAccount = finalAmount;
        await this.debtorRepository.recomputeSummary(Number(note.client_id), companyKey, queryRunner);
      }

      if (journalEntryId != null) {
        await this.markCreditNotePostedBestEffort(creditNoteId, journalEntryId, finalAmount);
      } else {
        // The Sales DB credit note is marked processed without a journal ID;
        // accounting journal creation is deferred until Cashier payment.
        await this.markCreditNoteRequestPendingBestEffort(creditNoteId);
      }
      await queryRunner.commitTransaction();

      return {
        creditNoteId, creditNoteNo: note.credit_note_no, status: 'SUCCESS',
        journalEntryId, appliedToInvoice, excessToOnAccount,
        paymentCategory: category, refundId, refundStatus,
      };
    } catch (error: any) {
      await queryRunner.rollbackTransaction();
      const message = error.message || 'Unknown credit note posting error';
      this.logger.error(`Failed to post Credit Note ID: ${creditNoteId}. Error: ${message}`, error.stack);
      await this.markCreditNoteFailedBestEffort(creditNoteId, message);
      return { creditNoteId, creditNoteNo: null, status: 'FAILED', error: message };
    } finally {
      await queryRunner.release();
    }
  }

  // NOTE: syncPendingCreditNotes() (bulk auto-sync sweep) has been removed.
  // It relied on the event-mapping engine to derive lines with no human
  // review, which is exactly what this change eliminates — there is no
  // way to "auto post" a credit note anymore since posting requires
  // caller-supplied, balanced Dr/Cr lines. If you have a cron job or
  // scheduler calling syncPendingCreditNotes(), remove/rework that caller
  // too (it can no longer run unattended).

  // ==================== MANUAL JOURNAL CREATION ====================

  /**
   * TODO — CONFIRM AGAINST YOUR ACTUAL PostingService:
   * This assumes PostingService (voucher module) exposes a method for
   * creating a free-form, already-balanced Dr/Cr journal entry — the same
   * kind of call the "New Journal Voucher" screen makes when a user posts
   * manually. I only have `getExistingJournal(referenceType, referenceId)`
   * from what you shared, so the method name/signature below
   * (`createManualJournal`) is a placeholder — rename it to whatever your
   * PostingService actually calls it, and adjust the input shape
   * (accountId/debit/credit/narration per line, referenceType/referenceId/
   * referenceNo/date/narration at the header level) to match.
   *
   * If PostingService doesn't have anything suitable yet, the cleanest fix
   * is to add one method there (e.g. `createManualJournal`) that both this
   * flow and the New Journal Voucher screen call, rather than duplicating
   * journal-entry/journal-entry-line persistence logic here.
   */
  private async createManualJournalEntry(
    note: any,
    payload: PostCreditNoteDto,
    invoiceVoucher: { voucher_number: string | null } | null,
    qr: QueryRunner,
    deferPosting = false,
  ): Promise<number> {
    // The journal date must always match the source Sales Credit Note's
    // MySQL DATE value. Ignore the client-supplied date to prevent timezone
    // and stale-form values from changing the accounting period.
    const entryDate = dateOnlyAsDate(note.credit_note_date);

    const invoiceRef =
      invoiceVoucher?.voucher_number || note.sales_invoice_no || note.sales_invoice_id || 'N/A';

    const narration =
      payload.narration?.trim() ||
      (note.return_reason
        ? `Credit Note ${note.credit_note_no} — ${note.return_reason} (against voucher ${invoiceRef})`
        : `Credit Note ${note.credit_note_no} against invoice voucher ${invoiceRef}`);

    const journal = await this.postingService.createManualJournal(
      {
        referenceType: 'SALES_CREDIT_NOTE',
        referenceId: Number(note.credit_note_id),
        referenceNo: payload.reference?.trim() || note.credit_note_no || '',
        date: entryDate,
        companyKey: note.company_key != null ? String(note.company_key) : undefined,
        companyId: note.company_key != null ? Number(note.company_key) : undefined,
        narration,
        deferPosting,
        lines: payload.lines.map((l) => ({
          accountId: l.account_id,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          narration: l.line_narration?.trim() || narration,
        })),
      },
      qr,
    );

    if (!journal?.id) {
      throw new Error(
        `Accounting Core Engine Error: no journal entry id returned for credit note ${note.credit_note_id}`,
      );
    }

    return journal.id;
  }

  /**
   * Server-side re-validation of the lines the client sent — never trust
   * the frontend's balance check alone. class-validator on PostCreditNoteDto
   * already enforces shape/types; this enforces the accounting rules.
   */
  private validatePostingLines(payload: PostCreditNoteDto): void {
    const lines = payload.lines ?? [];

    if (lines.length < 2) {
      throw new BadRequestException('At least two accounting lines are required to post a credit note.');
    }

    for (const line of lines) {
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;

      if (!line.account_id) {
        throw new BadRequestException('Every line must have an account selected.');
      }
      if (debit > 0 && credit > 0) {
        throw new BadRequestException('A line cannot have both a debit and a credit amount.');
      }
      if (debit <= 0 && credit <= 0) {
        throw new BadRequestException('Every line must have a debit or a credit amount greater than zero.');
      }
    }

    const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
    const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);

    if (Math.abs(totalDebit - totalCredit) >= 0.01) {
      throw new BadRequestException(
        `Entries are not balanced: total debit ${totalDebit.toFixed(2)} vs total credit ${totalCredit.toFixed(2)}.`,
      );
    }

    if (!payload.narration?.trim()) {
      throw new BadRequestException('Narration is required to post a credit note.');
    }
  }

  // ==================== AR SIDE-EFFECTS ====================

  private async applyCreditToInvoice(
    sourceInvoiceId: number,
    clientId: number,
    companyKey: string | undefined,
    creditAmount: number,
    note: any,
    journalEntryId: number,
    qr: QueryRunner,
  ): Promise<{ appliedToInvoice: number; excess: number }> {
    const { appliedToInvoice, excess } = await this.invoiceStateRepository.applyCreditNote(
      sourceInvoiceId,
      creditAmount,
      qr,
    );

    if (excess > 0) {
      this.logger.log(
        `[CREDIT NOTE] Invoice ${sourceInvoiceId} could only absorb ${appliedToInvoice} of ${creditAmount}; ` +
        `parking ${excess} as ON_ACCOUNT credit for client ${clientId}.`,
      );
      await this.creditToOnAccount(clientId, companyKey, excess, note, qr, journalEntryId);
    }

    await this.ledgerRepository.createEntry(
      {
        client_id: clientId,
        company_key: companyKey,
        entry_date: note.credit_note_date || new Date(),
        debit: creditAmount,
        credit: 0,
        source_type: 'CREDIT_NOTE' as any,
        source_id: note.credit_note_id,
        particulars: `Credit Note ${note.credit_note_no}`,
        description: note.return_reason || note.reason || `Sales return / credit`,
        journal_entry_id: journalEntryId,
        voucher_number: note.credit_note_no,
      } as any,
      qr,
    );

    await this.debtorRepository.recomputeSummary(clientId, companyKey, qr);

    return { appliedToInvoice, excess };
  }

  private async creditToOnAccount(
    clientId: number,
    companyKey: string | undefined,
    amount: number,
    note: any,
    qr: QueryRunner,
    journalEntryId?: number,
  ): Promise<void> {
    await this.unallocatedRepository.create(
      {
        client_id: clientId,
        company_key: companyKey,
        source_receipt_id: null,
        amount,
        balance_type: BalanceType.ON_ACCOUNT,
      } as any,
      qr,
    );

    if (journalEntryId === undefined) {
      await this.ledgerRepository.createEntry(
        {
          client_id: clientId,
          company_key: companyKey,
          entry_date: note.credit_note_date || new Date(),
          debit: amount,
          credit: 0,
          source_type: 'CREDIT_NOTE' as any,
          source_id: note.credit_note_id,
          particulars: `Credit Note ${note.credit_note_no} (on-account)`,
          description: note.return_reason || note.reason || `Sales return / credit — no linked invoice`,
          voucher_number: note.credit_note_no,
        } as any,
        qr,
      );
    }
  }

  // ==================== SALES DB SYNC (best-effort) ====================

  private async markCreditNoteRequestPendingBestEffort(creditNoteId: number): Promise<void> {
    try {
      // Keep Sales DB status in sync without claiming a journal was posted.
      await this.creditNoteRepository.markPosted(creditNoteId, null as any);
    } catch (error: any) {
      this.logger.warn(`[SALES SYNC FAILED] credit_note_id=${creditNoteId}: ${error.message}`);
    }
  }

  private async markCreditNotePostedBestEffort(
    creditNoteId: number,
    journalEntryId: number,
    finalAmount: number,
  ): Promise<void> {
    try {
      const note = await this.creditNoteRepository.markPosted(creditNoteId, journalEntryId);

      if (note?.sales_invoice_id) {
        await this.salesRepository.applyCreditedAmount(
          Number(note.sales_invoice_id),
          finalAmount,
        );
      }
    } catch (error: any) {
      this.logger.warn(`[SALES SYNC FAILED] credit_note_id=${creditNoteId}: ${error.message}`);
    }
  }

  private async markCreditNoteFailedBestEffort(creditNoteId: number, error: string): Promise<void> {
    try {
      await this.creditNoteRepository.markFailed(creditNoteId, error);
    } catch (e: any) {
      this.logger.warn(`[CREDIT NOTE] Could not record failure state for ${creditNoteId}: ${e.message}`);
    }
  }

  // ==================== INVOICE VOUCHER LOOKUP ====================

  private async getInvoiceVoucherStatus(
    salesInvoiceId: number | null,
  ): Promise<InvoiceVoucherStatus | null> {
    if (!salesInvoiceId) return null;

    let journal: Awaited<ReturnType<PostingService['getExistingJournal']>> = null;
    for (const referenceType of INVOICE_REFERENCE_TYPES) {
      journal = await this.postingService.getExistingJournal(referenceType, salesInvoiceId);
      if (journal) break;
    }

    if (!journal) {
      return { exists: false, is_posted: false, voucher_number: null, voucher_date: null,
               narration: null, journal_id: null, posted_at: null };
    }
    const lines = await this.postingService.getJournalLines(journal.id);
    const j: any = journal;
    return {
      exists: true,
      is_posted: !!journal.is_posted,
      voucher_number: journal.voucher_number,
      voucher_date: j.date ? String(j.date).slice(0, 10) : null,
      narration: j.narration ?? j.description ?? null,
      journal_id: journal.id,
      posted_at: journal.posted_at ? journal.posted_at.toString() : null,
      lines,
    };
  }

  private async requireInvoiceVoucherForPosting(
    note: any,
  ): Promise<{ voucher_number: string | null } | null> {
    if (!note.sales_invoice_id) {
      return null;
    }

    const salesInvoiceId = Number(note.sales_invoice_id);
    let journal: Awaited<ReturnType<PostingService['getExistingJournal']>> = null;
    for (const referenceType of INVOICE_REFERENCE_TYPES) {
      journal = await this.postingService.getExistingJournal(referenceType, salesInvoiceId);
      if (journal) break;
    }

    if (!journal) {
      throw new BadRequestException(
        `Cannot post credit note ${note.credit_note_id}: no accounting voucher exists yet ` +
        `for invoice ${note.sales_invoice_no ?? salesInvoiceId}. Post the invoice to accounting first.`,
      );
    }

    if (!journal.is_posted) {
      throw new BadRequestException(
        `Cannot post credit note ${note.credit_note_id}: invoice voucher ${journal.voucher_number} ` +
        `exists but is still a draft (not posted).`,
      );
    }

    return { voucher_number: journal.voucher_number };
  }

  // ==================== VALIDATION ====================

  private validateCreditNote(note: any): void {
    if (note.accounting_posted === 1 || note.accounting_posted === true) {
      throw new ConflictException(
        `Data State Guard Conflict: Credit note ${note.credit_note_id} is already posted.`,
      );
    }

    const status = String(note.approval_status ?? '').toUpperCase();
    if (status !== 'APPROVED') {
      throw new BadRequestException(
        `Credit note ${note.credit_note_id} is not approved (status: ${note.approval_status ?? 'UNKNOWN'}).`,
      );
    }

    const finalAmount = Number(note.final_amount ?? 0);
    if (finalAmount <= 0) {
      throw new BadRequestException(
        `Credit note ${note.credit_note_id} final_amount is ${finalAmount} — must exceed zero to post.`,
      );
    }
  }

  /** "Manage Outstanding" | "MANAGE_OUTSTANDING" | "manage-outstanding" -> same key. Null -> legacy behaviour. */
  private resolveCategory(raw: unknown): CreditNotePaymentCategory {
    const k = String(raw ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    return k === 'DIRECTPAYMENT' ? 'DIRECT_PAYMENT' : 'MANAGE_OUTSTANDING';
  }

  /** For the cashier page / reference drawer. */
  public async getInvoiceVoucherForCreditNote(creditNoteId: number) {
    const note = await this.creditNoteRepository.findById(creditNoteId);
    if (!note) throw new NotFoundException(`Credit note ${creditNoteId} not found`);
    return this.getInvoiceVoucherStatus(
      note.sales_invoice_id != null ? Number(note.sales_invoice_id) : null,
    );
  }
}
