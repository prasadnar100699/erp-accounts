// src/modules/accounting/sales-credit-note/services/credit-note-refund.service.ts
import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

import { PostingService } from '../../voucher/services/posting.service';
import { ARService } from '../../ar/services/ar.service';
import { ARLedgerRepository } from '../../ar/repositories/ar-ledger.repository';
import { CashTransactionRepository } from '../../cashier/repositories/cash-transaction.repository';
import { CashierService } from '../../cashier/services/cashier.service';
import { PaymentModeRulesService } from '../../cashier/services/payment-mode-rules.service';
import { CreditNoteRefundDto, PostCreditNoteDto } from '../dto/credit-note-post.dto';
import { CreditNoteRefundListQueryDto, PayCreditNoteRefundDto } from '../dto/credit-note-refund.dto';
import { ARDebtorAccountRepository } from '../../ar/repositories/ar-debtor-account.repository';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const ymd = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// SQL DATE / HTML date values must not be shifted by server timezone parsing.
const dateOnly = (value: any): string => {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${p(value.getMonth() + 1)}-${p(value.getDate())}`;
  }
  return String(value).slice(0, 10);
};
const dateOnlyAsDate = (value: any): Date => {
  const date = dateOnly(value);
  return date ? new Date(`${date}T12:00:00.000Z`) : new Date();
};

export interface RefundCreateResult {
  refundId: number;
  status: 'PENDING' | 'PAID';
  modeCategory: string;
}

@Injectable()
export class CreditNoteRefundService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource, // Accounts DB
    private readonly postingService: PostingService,
    private readonly modeRules: PaymentModeRulesService,
    private readonly arService: ARService,
    private readonly ledgerRepo: ARLedgerRepository,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly cashierService: CashierService,
  ) {}

  // ───────────────────────── create (called from CN posting) ─────────────────────────

  /**
   * Runs INSIDE the credit-note posting transaction.
   * Cashier Payee enabled -> PENDING request for Cashier.
   * Cashier Payee disabled -> settle non-cash mode immediately in the same CNV.
   */
  async createFromCreditNote(
    p: {
      note: any;
      refund?: CreditNoteRefundDto;
      lines: PostCreditNoteDto['lines'];
      cnJournalId: number | null;
      pendingJournalLines: PostCreditNoteDto['lines'];
      pendingJournalDate: Date;
      pendingJournalNarration: string;
      pendingReferenceNo: string;
      entryDate: Date;
      actorId?: number;
      actorName: string;
    },
    qr: QueryRunner,
  ): Promise<RefundCreateResult> {
    const { note, refund, lines } = p;
    if (!refund?.payment_mode_id) {
      throw new BadRequestException('Select the refund payment mode for a Direct Payment credit note.');
    }

    const cashierPayee = refund.cashier_payee === true;
    const amount = round2(Number(note.final_amount ?? 0));
    if (amount <= 0) throw new BadRequestException('Credit note refund amount must be greater than zero.');
    const mode = await this.modeRules.getActiveMode(refund.payment_mode_id, cashierPayee);

    if (!cashierPayee && mode.category === 'CASH') {
      throw new BadRequestException('Cash payment mode is available only when Cashier Payee is enabled.');
    }

    // The submitted Accounting Lines are authoritative. For a direct bank
    // settlement the bank ledger is the credit line for the refund amount;
    // it is not a second ledger that must be selected in the refund form.
    const settlementCreditLine = lines.find(
      (l) => Number(l.credit) > 0 && Math.abs(Number(l.credit) - amount) < 0.01,
    );
    if (!settlementCreditLine) {
      throw new BadRequestException(
        `Direct Payment needs one credit line of ${amount.toFixed(2)} for the refund / settlement account.`,
      );
    }
    const refundAccountId = Number(settlementCreditLine.account_id);

    let ledgerId: number | null = null;
    let bankId: number | null = null;
    let bankName = refund.bank_name?.trim() || null;

    // Cashier Payee posts the exact saved journal lines when Cashier confirms
    // payment. Do not demand a second ledger selection at request creation.
    if (!cashierPayee && mode.category !== 'CASH') {
      ledgerId = refundAccountId || null;
      if (!ledgerId) {
        throw new BadRequestException(
          `Select a settlement ledger in Accounting Lines for ${mode.name}.`,
        );
      }

      const banks = await this.arService.getMappedBanks();
      const bank = banks.find((b: any) => Number(b.ledger_account_id) === ledgerId);
      if (mode.category === 'BANK' && !bank) {
        throw new BadRequestException(
          'The Bank Transfer credit line must be an active mapped bank ledger selected in Accounting Lines.',
        );
      }
      bankId = bank ? Number(bank.bank_id) : null;
      bankName = bankName ?? bank?.bank_name ?? null;
      this.modeRules.validateInput(mode, {
        bankId,
        ledgerAccountId: ledgerId,
        referenceNo: refund.reference_no,
        bankName,
        chequeNo: refund.cheque_no,
        chequeDate: refund.cheque_date,
      });
    }

    // Cashier Payee requests preserve the exact accounting lines selected by
    // Accounts. They are posted as-is when Cashier pays; do not reject or
    // substitute a ledger at request creation. Immediate settlement retains
    // the existing distinct-ledger validation.
    // For immediate Bank Transfer, the submitted credit line itself is the
    // settlement ledger. It is expected to be the same account identified
    // above, so do not reject it as a duplicate customer/settlement account.

    const ins: any = await qr.query(
      `INSERT INTO sales_credit_note_refunds
       (credit_note_id, credit_note_no, credit_note_date, sales_invoice_id, sales_invoice_no,
        client_id, client_name, company_key, amount, cn_journal_entry_id, refund_account_id,
        payment_mode_id, payment_mode_code, payment_mode_category, cashier_payee, status, ledger_account_id,
        bank_id, bank_name, reference_no, cheque_no, cheque_date, narration, created_by,
        pending_journal_lines, pending_journal_date, pending_journal_narration, pending_reference_no)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        note.credit_note_id, note.credit_note_no ?? null,
        note.credit_note_date ? dateOnly(note.credit_note_date) : null,
        note.sales_invoice_id ?? null, note.sales_invoice_no ?? null,
        note.client_id ?? null, note.client_name ?? null, note.company_key ?? null,
        amount, cashierPayee ? null : p.cnJournalId, refundAccountId,
        mode.id, mode.code, mode.category, cashierPayee ? 1 : 0, ledgerId,
        bankId, bankName, refund.reference_no?.trim() || null,
        refund.cheque_no?.trim() || null, refund.cheque_date ?? null,
        refund.narration?.trim() || null, p.actorName,
        cashierPayee ? JSON.stringify(p.pendingJournalLines.map((l) => ({
          accountId: Number(l.account_id),
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          narration: l.line_narration?.trim() || p.pendingJournalNarration,
        }))) : null,
        cashierPayee ? dateOnly(p.pendingJournalDate) : null,
        cashierPayee ? p.pendingJournalNarration : null,
        cashierPayee ? p.pendingReferenceNo : null,
      ],
    );
    const refundId = Number(ins.insertId);

    if (cashierPayee) {
      return { refundId, status: 'PENDING', modeCategory: mode.category };
    }

    // Direct settlement: append to the CNV and post AR sub-ledger only now.
    const narration = refund.narration?.trim()
      || `Refund of Credit Note ${note.credit_note_no} via ${mode.name}`;
    const settlementDate = dateOnly(p.entryDate);
    const row = {
      id: refundId,
      credit_note_id: Number(note.credit_note_id),
      credit_note_no: note.credit_note_no,
      credit_note_date: note.credit_note_date,
      client_id: note.client_id,
      client_name: note.client_name,
      company_key: note.company_key,
      amount,
      cn_journal_entry_id: p.cnJournalId,
      refund_account_id: refundAccountId,
    };
    // The journal created by CreditNoteSyncService already contains the
    // accountant-approved settlement lines (e.g. Dr Sales / Cr Bank).
    // Appending another Dr refund-account / Cr bank pair would double-post
    // the refund. Only write the AR sub-ledger audit entries here.
    await this.createRefundArEntries(row, settlementDate, narration, qr);
    await qr.query(
      `UPDATE sales_credit_note_refunds
          SET status='PAID', paid_by=?, paid_by_name=?, paid_at=NOW(), narration=?
        WHERE id=? AND status='PENDING'`,
      [p.actorId ?? null, p.actorName, narration, refundId],
    );
    return { refundId, status: 'PAID', modeCategory: mode.category };
  }

  // ───────────────────────── settlement: any configured payment mode ─────────────────────────

  async pay(id: number, dto: PayCreditNoteRefundDto, user: any) {
    const actor = await this.cashierService.resolveActor(user);
    const qr = this.ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const [row] = await qr.query(
        `SELECT * FROM sales_credit_note_refunds WHERE id = ? FOR UPDATE`, [id],
      );
      if (!row) throw new NotFoundException('Credit note refund not found.');
      if (row.status !== 'PENDING') throw new ConflictException('This refund is already paid.');
      if (Number(row.cashier_payee) !== 1) {
        throw new BadRequestException('This refund is configured for direct settlement, not Cashier payment.');
      }

      const paymentDate = ymd(new Date());

      // Cashier Payee: all accounting ledger selections were captured by
      // Accounts in pending_journal_lines / ledger_account_id. Cashier must
      // not select or cause the backend to resolve a different ledger here.
      // The journal will be posted from the stored lines exactly as saved.
      const storedLines = typeof row.pending_journal_lines === 'string'
        ? JSON.parse(row.pending_journal_lines)
        : row.pending_journal_lines;
      if (!Array.isArray(storedLines) || storedLines.length < 2) {
        throw new BadRequestException('Pending Credit Note accounting lines are missing. The refund cannot be posted.');
      }
      const paymentLedgerId = Number(row.ledger_account_id ?? row.refund_account_id ?? 0) || null;

      const narration = dto.narration?.trim() || row.narration?.trim() ||
        `Refund of Credit Note ${row.credit_note_no} to ${row.client_name ?? 'client'}`;
      const receiverName = dto.receiverName?.trim() || row.client_name || 'Client';

      // Operational payment record only. The accounting journal is created
      // from the request's persisted lines below, in this same transaction.
      const cashTxId = await this.cashTxRepo.insert(
        {
          source_type: 'SALES_CREDIT_NOTE',
          direction: 'OUT',
          source_id: Number(row.id),
          source_ref: row.credit_note_no,
          company_key: row.company_key != null ? Number(row.company_key) : null,
          payment_date: paymentDate,
          amount: Number(row.amount),
          currency_code: 'BIF',
          local_currency: 'BIF',
          exchange_rate: 1,
          local_amount: Number(row.amount),
          narration,
          receiver_name: receiverName,
          paid_by: actor.id,
          status: row.payment_mode_category === 'CASH' ? 'CASH_PAID' : 'PAID',
          ledger_account_id: paymentLedgerId,
          payment_mode_id: Number(row.payment_mode_id),
          reference_no: row.reference_no ?? null,
          instrument_date: row.cheque_date ?? null,
          clearance_status: 'NOT_REQUIRED',
        },
        qr,
      );

      // Post only the accounting lines that Accounts selected and that were
      // persisted with this request. Do not append synthetic refund/settlement
      // lines and do not re-resolve payment ledgers during Cashier payment.
      const journalLines = storedLines.map((line: any) => ({
        accountId: Number(line.accountId ?? line.account_id),
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
        narration: line.narration ?? line.line_narration ?? narration,
      }));
      const journal = await this.postingService.createManualJournal({
        referenceType: 'SALES_CREDIT_NOTE',
        referenceId: Number(row.credit_note_id),
        referenceNo: row.pending_reference_no || row.credit_note_no || '',
        date: dateOnlyAsDate(paymentDate),
        companyKey: row.company_key != null ? String(row.company_key) : undefined,
        companyId: row.company_key != null ? Number(row.company_key) : undefined,
        narration: row.pending_journal_narration || narration,
        lines: journalLines,
        deferPosting: false,
      }, qr);
      const journalEntryId = Number(journal.id);
      await this.createRefundArEntries(row, paymentDate, narration, qr);

      await qr.query(
        `UPDATE sales_credit_note_refunds
            SET status='PAID', cn_journal_entry_id=?, receiver_name=?, cash_transaction_id=?,
                paid_by=?, paid_by_name=?, paid_at=NOW(), narration=?
          WHERE id=? AND status='PENDING'`,
        [journalEntryId, receiverName, cashTxId, actor.id, actor.name, narration, id],
      );

      await qr.commitTransaction();
      return {
        success: true,
        message: `Refund for ${row.credit_note_no} paid and the saved Credit Note accounting lines have been posted.`,
        data: { refundId: id, cashTransactionId: cashTxId, journalEntryId },
      };
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  }

  /** Backward-compatible method name for any existing internal caller. */
  async payCash(id: number, dto: PayCreditNoteRefundDto, user: any) {
    return this.pay(id, dto, user);
  }

  private async postSettlementAccounting(
    row: any,
    ledgerId: number,
    paymentDate: string,
    narration: string,
    qr: QueryRunner,
    actorId?: number,
  ): Promise<void> {
    const amount = Number(row.amount);
    const cnDate = row.credit_note_date ? dateOnly(row.credit_note_date) : paymentDate;
    await this.postingService.appendAndPostDeferredJournal(
      Number(row.cn_journal_entry_id),
      [
        {
          accountId: Number(row.refund_account_id),
          debit: amount,
          credit: 0,
          narration,
        },
        {
          accountId: ledgerId,
          debit: 0,
          credit: amount,
          narration,
        },
      ],
      qr,
      actorId,
    );

    await this.createRefundArEntries(row, paymentDate, narration, qr);
  }

  private async createRefundArEntries(
    row: any,
    paymentDate: string,
    narration: string,
    qr: QueryRunner,
  ): Promise<void> {
    const amount = Number(row.amount);
    const cnDate = row.credit_note_date ? dateOnly(row.credit_note_date) : paymentDate;
    // These AR sub-ledger events are written only when the refund is paid.
    await this.ledgerRepo.createEntry({
      client_id: Number(row.client_id),
      company_key: row.company_key != null ? String(row.company_key) : undefined,
      entry_date: dateOnlyAsDate(cnDate),
      debit: 0,
      credit: amount,
      source_type: 'CREDIT_NOTE' as any,
      source_id: Number(row.credit_note_id),
      particulars: `Credit Note ${row.credit_note_no} (direct payment)`,
      description: `Direct Payment credit note settled on ${paymentDate}`,
    }, qr);
    await this.ledgerRepo.createEntry({
      client_id: Number(row.client_id),
      company_key: row.company_key != null ? String(row.company_key) : undefined,
      entry_date: dateOnlyAsDate(paymentDate),
      debit: amount,
      credit: 0,
      source_type: 'CREDIT_NOTE_REFUND' as any,
      source_id: Number(row.id),
      particulars: `Refund of Credit Note ${row.credit_note_no}`,
      description: narration,
    }, qr);
  }

  // ───────────────────────── list ─────────────────────────

  async list(q: CreditNoteRefundListQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: string[] = ['cashier_payee = 1'];
    const params: any[] = [];

    if (q.modeCategory) { where.push('payment_mode_category = ?'); params.push(q.modeCategory); }
    if (q.companyKey != null) { where.push('company_key = ?'); params.push(q.companyKey); }
    if (q.fromDate) { where.push('credit_note_date >= ?'); params.push(q.fromDate); }
    if (q.toDate) { where.push('credit_note_date <= ?'); params.push(q.toDate); }
    if (q.search?.trim()) {
      const s = `%${q.search.trim()}%`;
      where.push('(credit_note_no LIKE ? OR sales_invoice_no LIKE ? OR client_name LIKE ?)');
      params.push(s, s, s);
    }
    const base = where.join(' AND ');
    const listWhere = q.status ? `${base} AND status = ?` : base;
    const listParams = q.status ? [...params, q.status] : params;

    const [rows, cnt, sum] = await Promise.all([
      this.ds.query(
        `SELECT r.*, je.voucher_number AS cn_voucher_number
         FROM sales_credit_note_refunds r
         LEFT JOIN journal_entries je ON je.id = r.cn_journal_entry_id
         WHERE ${listWhere}
         ORDER BY r.id DESC LIMIT ? OFFSET ?`,
        [...listParams, limit, (page - 1) * limit],
      ),
      this.ds.query(`SELECT COUNT(*) AS c FROM sales_credit_note_refunds WHERE ${listWhere}`, listParams),
      this.ds.query(
        `SELECT
           COUNT(*) AS total_count, COALESCE(SUM(amount),0) AS total_amount,
           COALESCE(SUM(status='PAID'),0) AS paid_count,
           COALESCE(SUM(CASE WHEN status='PAID' THEN amount ELSE 0 END),0) AS paid_amount,
           COALESCE(SUM(status='PENDING'),0) AS pending_count,
           COALESCE(SUM(CASE WHEN status='PENDING' THEN amount ELSE 0 END),0) AS pending_amount
         FROM sales_credit_note_refunds WHERE ${base}`,
        params,
      ),
    ]);

    const s = sum?.[0] ?? {};
    return {
      success: true,
      data: rows.map((r: any) => ({
        id: Number(r.id),
        creditNoteId: Number(r.credit_note_id),
        creditNoteNo: r.credit_note_no ?? '',
        creditNoteDate: r.credit_note_date ? dateOnly(r.credit_note_date) : '',
        salesInvoiceId: r.sales_invoice_id != null ? Number(r.sales_invoice_id) : null,
        salesInvoiceNo: r.sales_invoice_no ?? '',
        clientId: r.client_id != null ? Number(r.client_id) : null,
        clientName: r.client_name ?? '',
        amount: Number(r.amount),
        paymentMode: r.payment_mode_code ?? '',
        modeCategory: r.payment_mode_category,
        bankName: r.bank_name ?? null,
        referenceNo: r.reference_no ?? null,
        chequeNo: r.cheque_no ?? null,
        chequeDate: r.cheque_date ? dateOnly(r.cheque_date) : null,
        status: r.status,
        receiverName: r.receiver_name ?? null,
        paidByName: r.paid_by_name ?? null,
        paidAt: r.paid_at ?? null,
        cashTransactionId: r.cash_transaction_id != null ? Number(r.cash_transaction_id) : null,
        voucherNumber: r.cn_voucher_number ?? null,
        narration: r.narration ?? null,
      })),
      pagination: {
        page, limit,
        total: Number(cnt?.[0]?.c ?? 0),
        pages: Math.ceil(Number(cnt?.[0]?.c ?? 0) / limit) || 0,
      },
      summary: {
        totalCount: Number(s.total_count ?? 0), totalAmount: Number(s.total_amount ?? 0),
        paidCount: Number(s.paid_count ?? 0), paidAmount: Number(s.paid_amount ?? 0),
        pendingCount: Number(s.pending_count ?? 0), pendingAmount: Number(s.pending_amount ?? 0),
      },
    };
  }
}