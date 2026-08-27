// src/modules/accounting/sales-credit-note/services/credit-note-sync.service.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';

import { CreditNoteRepository } from '../repositories/credit-note.repository';
import { CreditNoteEntity } from '../../integration/entities/credit-note.entity';

import { ARInvoiceStateRepository } from '../../ar/repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../../ar/repositories/ar-debtor-account.repository';
import { ARLedgerRepository } from '../../ar/repositories/ar-ledger.repository';
import { ARUnallocatedBalanceRepository } from '../../ar/repositories/ar-unallocated-balance.repository';
import { BalanceType } from '../../entities/ar-unallocated-balance.entity';

import { SalesRepository } from '../../sync/repositories/sales.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';

// NEW: reuse the existing journal lookup instead of re-querying JournalEntry
// directly from this service. PostingService already exposes
// getExistingJournal(referenceType, referenceId) — see voucher module.
import { PostingService } from '../../voucher/services/posting.service';

export interface CreditNoteSyncResult {
  creditNoteId: number;
  creditNoteNo: string | null;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
  journalEntryId?: number;
  appliedToInvoice?: number;
  excessToOnAccount?: number;
  error?: string;
}

export interface BulkCreditNoteSyncSummary {
  success: number;
  failed: number;
  total: number;
  results: CreditNoteSyncResult[];
}

// NEW: shape returned to the UI describing whether/how the source sales
// invoice has been posted to accounting, so the credit-note screen can
// show "Invoice voucher SV-000482-2026 — Posted" (or block posting).
export interface InvoiceVoucherStatus {
  exists: boolean;
  is_posted: boolean;
  voucher_number: string | null;
  journal_id: number | null;
  posted_at: string | null;
}

// TODO: confirm these are the exact event_code / reference_type strings used
// when the sales-invoice flow calls postEvent(...). Inferred from the
// accounting_event table (event_code column): SALES_INVOICE / CASH_SALES_INVOICE.
// If the sales-invoice sync service passes something else as reference_type
// into EventPostingService, update INVOICE_REFERENCE_TYPES below to match —
// otherwise this lookup will always report "not found".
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
    private readonly eventPostingService: EventPostingService,
    private readonly postingService: PostingService, // NEW
  ) {}

  // ==================== PREVIEW (read-only) ====================

  public async getAccountingPreview(creditNoteId: number) {
    const note = await this.creditNoteRepository.findById(creditNoteId);
    if (!note) throw new NotFoundException(`Credit note ${creditNoteId} not found`);

    const totalAmount = Number(note.total_amount ?? 0);
    const discount = Number(note.discount_amount ?? 0);
    const taxAmount = Number(note.tax_amount ?? 0);
    const finalAmount = Number(note.final_amount ?? 0);
    const cogsAmount = Number(note.cogs_amount ?? 0);

    // Same logic as buildPostingContext
    const revenueAmount = totalAmount + discount;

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

    // NEW: does the source sales invoice already have an accounting voucher,
    // and is it posted? Surfaced to the UI so the credit note screen can show
    // voucher status before the user tries to post the credit note.
    const invoiceVoucher = await this.getInvoiceVoucherStatus(
      note.sales_invoice_id != null ? Number(note.sales_invoice_id) : null,
    );

    // Preview mirrors the real SALES_CREDIT_NOTE mapping lines
    const accountingPreview: Array<{
      entry_type: 'DEBIT' | 'CREDIT';
      account: string;
      amount: number;
      description: string;
    }> = [];

    // 10  CREDIT Customer / AR
    accountingPreview.push({
      entry_type: 'CREDIT',
      account: 'Customer / Accounts Receivable',
      amount: finalAmount,
      description: note.client_name
        ? `Reduces amount owed by ${note.client_name}`
        : 'Reduces amount owed by customer',
    });

    // 15  CREDIT Discount Allowed (only if > 0)
    if (discount > 0) {
      accountingPreview.push({
        entry_type: 'CREDIT',
        account: 'Discount Allowed (5310)',
        amount: discount,
        description: 'Reverse Discount Allowed',
      });
    }

    // 20  DEBIT Output TVA
    if (taxAmount > 0) {
      accountingPreview.push({
        entry_type: 'DEBIT',
        account: 'Output Tax (TVA) (1310)',
        amount: taxAmount,
        description: 'Reverse Output TVA',
      });
    }

    // 30  DEBIT Sales Account
    accountingPreview.push({
      entry_type: 'DEBIT',
      account: 'Sales Account (4110)',
      amount: revenueAmount,
      description: `Reverse sales on invoice ${note.sales_invoice_no ?? note.sales_invoice_id ?? 'N/A'}`,
    });

    // 40/45  COGS + Stock (only if goods are returned and cost is known)
    if (cogsAmount > 0) {
      accountingPreview.push({
        entry_type: 'CREDIT',
        account: 'Cost of Goods Sold (5150)',
        amount: cogsAmount,
        description: 'Reverse Cost of Goods Sold',
      });
      accountingPreview.push({
        entry_type: 'DEBIT',
        account: 'Stock-in-Hand (1161)',
        amount: cogsAmount,
        description: 'Restore Stock-in-Hand',
      });
    }

    const totalDebit =
      revenueAmount + taxAmount + (cogsAmount > 0 ? cogsAmount : 0);
    const totalCredit =
      finalAmount + discount + (cogsAmount > 0 ? cogsAmount : 0);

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
        cogs_amount: cogsAmount,
        approval_status: note.approval_status,
        return_reason: note.return_reason,
        posting_status: note.accounting_posted ? 'POSTED' : 'PENDING',
      },
      invoice_voucher: invoiceVoucher, // NEW
      allocation: {
        outstanding_on_invoice: outstandingOnInvoice,
        applied_to_invoice: appliedToInvoice,
        excess_to_on_account: excessToOnAccount,
      },
      accountingPreview,
      totals: {
        totalDebit,
        totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 1,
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

  // ==================== SYNC / POSTING ====================

  public async syncCreditNote(creditNoteId: number): Promise<CreditNoteSyncResult> {
    this.logger.log(`Initiating accounting sync for Credit Note ID: ${creditNoteId}`);

    const queryRunner: QueryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const note = await this.creditNoteRepository.findById(creditNoteId);
      if (!note) {
        throw new NotFoundException(`Credit note ${creditNoteId} not found`);
      }

      this.validateCreditNote(note);

      // NEW: a credit note may only be posted against an invoice that
      // already has a posted accounting voucher. This both prevents
      // posting a return before the underlying sale is in the ledger,
      // and gives us the voucher number to thread into the credit note's
      // own journal narration below.
      const invoiceVoucher = await this.requireInvoiceVoucherForPosting(note);

      const finalAmount = Number(note.final_amount ?? 0);
      const context = this.buildPostingContext(note, invoiceVoucher?.voucher_number ?? null);

      const postingResult = await this.eventPostingService.postEvent(
        'SALES_CREDIT_NOTE',
        context,
        queryRunner,
      );

      if (!postingResult?.journalEntryId) {
        throw new Error(
          `Accounting Core Engine Error: No journal entry id returned for credit note ${creditNoteId}`,
        );
      }

      let appliedToInvoice = 0;
      let excessToOnAccount = 0;

      if (note.sales_invoice_id) {
        const result = await this.applyCreditToInvoice(
          Number(note.sales_invoice_id),
          Number(note.client_id),
          note.company_key != null ? String(note.company_key) : undefined,
          finalAmount,
          note,
          postingResult.journalEntryId,
          queryRunner,
        );
        appliedToInvoice = result.appliedToInvoice;
        excessToOnAccount = result.excess;
      } else {
        this.logger.warn(
          `[CREDIT NOTE] ${creditNoteId} has no sales_invoice_id — posting full amount as ON_ACCOUNT credit.`,
        );
        await this.creditToOnAccount(
          Number(note.client_id),
          note.company_key != null ? String(note.company_key) : undefined,
          finalAmount,
          note,
          queryRunner,
        );
        excessToOnAccount = finalAmount;

        await this.debtorRepository.recomputeSummary(
          Number(note.client_id),
          note.company_key != null ? String(note.company_key) : undefined,
          queryRunner,
        );
      }

      await this.markCreditNotePostedBestEffort(creditNoteId, postingResult.journalEntryId, finalAmount);

      await queryRunner.commitTransaction();

      this.logger.log(
        `Successfully synchronized Credit Note ID: ${creditNoteId} ` +
        `(applied=${appliedToInvoice}, excess=${excessToOnAccount}, journal=${postingResult.journalEntryId})`,
      );

      return {
        creditNoteId,
        creditNoteNo: note.credit_note_no,
        status: 'SUCCESS',
        journalEntryId: postingResult.journalEntryId,
        appliedToInvoice,
        excessToOnAccount,
      };
    } catch (error: any) {
      await queryRunner.rollbackTransaction();

      const message = error.message || 'Unknown credit note posting error';
      this.logger.error(`Failed to post Credit Note ID: ${creditNoteId}. Error: ${message}`, error.stack);

      await this.markCreditNoteFailedBestEffort(creditNoteId, message);

      return {
        creditNoteId,
        creditNoteNo: null,
        status: 'FAILED',
        error: message,
      };
    } finally {
      await queryRunner.release();
    }
  }

  public async syncPendingCreditNotes(): Promise<BulkCreditNoteSyncSummary> {
    this.logger.log('Starting sweep of pending sales credit notes...');

    const pending = await this.creditNoteRepository.getAllPendingCreditNotes();

    const results: CreditNoteSyncResult[] = [];
    let successCount = 0;
    let failedCount = 0;

    for (const note of pending) {
      const outcome = await this.syncCreditNote(note.credit_note_id);
      results.push(outcome);
      if (outcome.status === 'SUCCESS') successCount++;
      else failedCount++;
    }

    return {
      success: successCount,
      failed: failedCount,
      total: pending.length,
      results,
    };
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

  // ==================== INVOICE VOUCHER LOOKUP (NEW) ====================

  /**
   * Read-only lookup used by getAccountingPreview() so the UI can display
   * whether the source sales invoice has an accounting voucher yet, and
   * whether that voucher is posted, without blocking anything.
   */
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
      return {
        exists: false,
        is_posted: false,
        voucher_number: null,
        journal_id: null,
        posted_at: null,
      };
    }

    return {
      exists: true,
      is_posted: !!journal.is_posted,
      voucher_number: journal.voucher_number,
      journal_id: journal.id,
      posted_at: journal.posted_at ? journal.posted_at.toString() : null,
    };
  }

  /**
   * Enforcement version used inside syncCreditNote(). Throws instead of
   * returning a "not found" status, so a credit note can never be posted
   * against an invoice that has no voucher, or one that's still a draft.
   * Returns the invoice's journal so the caller can thread its voucher
   * number into the credit note's own posting context/narration.
   */
  private async requireInvoiceVoucherForPosting(
    note: any,
  ): Promise<{ voucher_number: string | null } | null> {
    if (!note.sales_invoice_id) {
      // No linked invoice at all — credit note posts as a standalone
      // ON_ACCOUNT credit, nothing to require here.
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

  // ==================== PRIVATE HELPERS ====================

  private buildPostingContext(note: any, invoiceVoucherNumber: string | null): PostingContext {
    const totalAmount = Number(note.total_amount ?? 0);
    const discount = Number(note.discount_amount ?? 0);
    const taxAmount = Number(note.tax_amount ?? 0);
    const finalAmount = Number(note.final_amount ?? 0);
    const cogsAmount = Number(note.cogs_amount ?? 0);

    // Mirrors SalesSyncService: total_amount is already post-discount,
    // so the gross figure being reversed is total_amount + discount.
    const revenueAmount = totalAmount + discount;

    const invoiceRef =
      invoiceVoucherNumber || note.sales_invoice_no || note.sales_invoice_id || 'N/A';

    return {
      reference_id: Number(note.credit_note_id),
      reference_no: note.credit_note_no || '',
      reference_type: 'SALES_CREDIT_NOTE',

      invoice_date: note.credit_note_date ? new Date(note.credit_note_date) : new Date(),
      client_id: Number(note.client_id),
      company_key: note.company_key != null ? String(note.company_key) : undefined,

      amount: finalAmount,
      grand_total: finalAmount,

      customer_ledger_amount: finalAmount,   // CREDIT — reduces AR
      revenue_amount: revenueAmount,          // DEBIT  — reverses Sales Account
      tax_amount: taxAmount,                  // DEBIT  — reverses Output TVA
      discount_amount: discount,              // CREDIT — reverses Discount Allowed
      cogs_amount: cogsAmount,                // CREDIT COGS + DEBIT Stock
      total_amount: totalAmount,

      currency: 'BIF',
      exchange_rate: 1.0,

      description: `Sales Credit Note - ${note.credit_note_no}`,
      // NEW: narration now always names the specific invoice VOUCHER NUMBER
      // (falling back to invoice no / id if no voucher was found), so the
      // credit note's journal is traceably linked to the voucher it's
      // reversing, not just the invoice record.
      narration: note.return_reason
        ? `Credit Note ${note.credit_note_no} — ${note.return_reason} (against voucher ${invoiceRef})`
        : `Credit Note ${note.credit_note_no} against invoice voucher ${invoiceRef}`,

      // If PostingContext / JournalEntry gains a dedicated
      // "related_voucher_number" (or similar) column, set it explicitly
      // here instead of relying on narration text — that would let you
      // query "all credit notes against voucher X" directly. Wire it up
      // once that column exists; share the entity/interface and I'll
      // update this.
    } as PostingContext;
  }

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
}