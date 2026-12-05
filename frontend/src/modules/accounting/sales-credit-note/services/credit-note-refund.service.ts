// src/modules/accounting/sales-credit-note/services/credit-note-refund.service.ts
import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

import { PostingService } from '../../voucher/services/posting.service';
import { ARLedgerRepository } from '../../ar/repositories/ar-ledger.repository';
import { CashTransactionRepository } from '../../cashier/repositories/cash-transaction.repository';
import { CashierService } from '../../cashier/services/cashier.service';
import { PaymentModeRulesService } from '../../cashier/services/payment-mode-rules.service';
import { CreditNoteRefundDto, PostCreditNoteDto } from '../dto/credit-note-post.dto';
import { CreditNoteRefundListQueryDto, PayCreditNoteRefundDto } from '../dto/credit-note-refund.dto';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const ymd = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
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
      cnJournalId: number;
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

    const customerLine = lines.find(
      (l) => Number(l.credit) > 0 && Math.abs(Number(l.credit) - amount) < 0.01,
    );
    if (!customerLine) {
      throw new BadRequestException(
        `Direct Payment needs one credit line of ${amount.toFixed(2)} (the selected cash/bank settlement account).`,
      );
    }

    // The credit line in the confirmed CNV accounting lines is the actual
    // cash/bank ledger for the refund. Do not infer a settlement account from
    // the debit line (that is normally the sales-reversal account).
    const refundAccountId = Number(customerLine.account_id);
    const ledgerId = refundAccountId;

    // Payment-mode-specific instrument details are stored for display only.
    // Cashier does not choose or change accounting ledgers.
    const bankName = refund.bank_name?.trim() || null;
    const bankId: number | null = null;

    const ins: any = await qr.query(
      `INSERT INTO sales_credit_note_refunds
       (credit_note_id, credit_note_no, credit_note_date, sales_invoice_id, sales_invoice_no,
        client_id, client_name, company_key, amount, cn_journal_entry_id, refund_account_id,
        payment_mode_id, payment_mode_code, payment_mode_category, cashier_payee, status, ledger_account_id,
        bank_id, bank_name, reference_no, cheque_no, cheque_date, narration, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,?,?,?,?,?,?,?)`,
      [
        note.credit_note_id, note.credit_note_no ?? null,
        note.credit_note_date ? ymd(new Date(note.credit_note_date)) : null,
        note.sales_invoice_id ?? null, note.sales_invoice_no ?? null,
        note.client_id ?? null, note.client_name ?? null, Number(note.company_key ?? note.companyKey) || null,
        amount, p.cnJournalId, refundAccountId,
        mode.id, mode.code, mode.category, cashierPayee ? 1 : 0, ledgerId,
        bankId, bankName, refund.reference_no?.trim() || null,
        refund.cheque_no?.trim() || null, refund.cheque_date ?? null,
        refund.narration?.trim() || null, p.actorName,
      ],
    );
    const refundId = Number(ins.insertId);

    if (cashierPayee) {
      return { refundId, status: 'PENDING', modeCategory: mode.category };
    }

    // Direct settlement without Cashier Payee: the original CNV is already posted;
    // create its AR sub-ledger entries now.
    const narration = refund.narration?.trim()
      || `Refund of Credit Note ${note.credit_note_no} via ${mode.name}`;
    const settlementDate = ymd(p.entryDate);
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
    await this.postSettlementAccounting(row, settlementDate, narration, qr, p.actorId);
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

      // Cashier only confirms payment. The settlement account was selected
      // by Accounts in the original Credit Note Accounting Lines.
      const paymentDate = ymd(new Date());
      const mode = await this.modeRules.getActiveMode(Number(row.payment_mode_id));
      // The settlement ledger is already captured in the Credit Note's
      // confirmed accounting lines and stored with the pending refund.
      const ledgerId = Number(row.ledger_account_id ?? row.refund_account_id ?? 0);
      if (!ledgerId) {
        throw new BadRequestException(
          'The payment ledger is missing from this Credit Note accounting entry.',
        );
      }

      const narration = dto.narration?.trim() || row.narration?.trim() ||
        `Refund of Credit Note ${row.credit_note_no} to ${row.client_name ?? 'client'}`;
      const receiverName = dto.receiverName?.trim() || row.client_name || 'Client';

      // Operational payment record. The original CNV draft is posted below
      // in the same transaction after Cashier confirms the payment.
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
          status: mode.category === 'CASH' ? 'CASH_PAID' : 'PAID',
          ledger_account_id: ledgerId,
          payment_mode_id: Number(row.payment_mode_id),
          reference_no: row.reference_no ?? null,
          instrument_date: row.cheque_date ?? null,
          clearance_status: 'NOT_REQUIRED',
        },
        qr,
      );

      await this.postSettlementAccounting(row, paymentDate, narration, qr, actor.id);

      await qr.query(
        `UPDATE sales_credit_note_refunds
            SET status='PAID', ledger_account_id=?, receiver_name=?, cash_transaction_id=?,
                paid_by=?, paid_by_name=?, paid_at=NOW(), narration=?
          WHERE id=? AND status='PENDING'`,
        [ledgerId, receiverName, cashTxId, actor.id, actor.name, narration, id],
      );

      await qr.commitTransaction();
      return {
        success: true,
        message: `Refund for ${row.credit_note_no} recorded against the original Credit Note Voucher.`,
        data: { refundId: id, cashTransactionId: cashTxId, journalEntryId: Number(row.cn_journal_entry_id) },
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
    paymentDate: string,
    narration: string,
    qr: QueryRunner,
    actorId?: number,
  ): Promise<void> {
    const amount = Number(row.amount);
    const cnDate = row.credit_note_date ? ymd(new Date(row.credit_note_date)) : paymentDate;
    const journalId = Number(row.cn_journal_entry_id);
    const companyId = row.company_key != null ? Number(row.company_key) : null;

    // company_key is represented by company_id in journal_entries and
    // general_ledger_entries. Backfill older pending CNVs before posting.
    if (companyId != null) {
      await qr.query(
        `UPDATE journal_entries
            SET company_id = ?
          WHERE id = ? AND (company_id IS NULL OR company_id = 0)`,
        [companyId, journalId],
      );
      await qr.query(
        `UPDATE general_ledger_entries
            SET company_id = ?
          WHERE journal_entry_id = ? AND (company_id IS NULL OR company_id = 0)`,
        [companyId, journalId],
      );
    }

    // Cashier Payee: the original CNV was saved as a draft. Post its original
    // accounting lines now, only after Cashier confirms the refund.
    // For non-Cashier direct settlement this is already posted, so PostingService
    // safely returns already_posted without duplicating GL rows.
    await this.postingService.postJournalWithManager(
      journalId,
      qr.manager,
      actorId ?? 0,
      'system',
    );

    // Customer AR sub-ledger entries are also created only after payment.
    await this.ledgerRepo.createEntry({
      client_id: Number(row.client_id),
      company_key: companyId != null ? String(companyId) : undefined,
      entry_date: new Date(cnDate),
      debit: 0,
      credit: amount,
      source_type: 'CREDIT_NOTE' as any,
      source_id: Number(row.credit_note_id),
      particulars: `Credit Note ${row.credit_note_no} (direct payment)`,
      description: `Direct Payment credit note settled on ${paymentDate}`,
      journal_entry_id: journalId,
    }, qr);
    await this.ledgerRepo.createEntry({
      client_id: Number(row.client_id),
      company_key: companyId != null ? String(companyId) : undefined,
      entry_date: new Date(paymentDate),
      debit: amount,
      credit: 0,
      source_type: 'CREDIT_NOTE_REFUND' as any,
      source_id: Number(row.id),
      particulars: `Refund of Credit Note ${row.credit_note_no}`,
      description: narration,
      journal_entry_id: journalId,
    }, qr);
  }

  /** Read-only payment metadata for the Accounts Credit Note detail view. */
  async getByCreditNoteId(creditNoteId: number) {
    const rows = await this.ds.query(
      `SELECT id, company_key, amount, payment_mode_code, payment_mode_category,
              status, receiver_name, narration, paid_by_name, paid_at
         FROM sales_credit_note_refunds
        WHERE credit_note_id = ?
        LIMIT 1`,
      [creditNoteId],
    );
    const row = rows?.[0];
    if (!row) return null;
    return {
      id: Number(row.id),
      companyKey: row.company_key != null ? Number(row.company_key) : null,
      amount: Number(row.amount),
      paymentMode: row.payment_mode_code ?? '',
      modeCategory: row.payment_mode_category ?? '',
      status: row.status,
      receiverName: row.receiver_name ?? null,
      narration: row.narration ?? null,
      paidByName: row.paid_by_name ?? null,
      paidAt: row.paid_at ?? null,
    };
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
        creditNoteDate: r.credit_note_date ? ymd(new Date(r.credit_note_date)) : '',
        salesInvoiceId: r.sales_invoice_id != null ? Number(r.sales_invoice_id) : null,
        salesInvoiceNo: r.sales_invoice_no ?? '',
        clientId: r.client_id != null ? Number(r.client_id) : null,
        clientName: r.client_name ?? '',
        companyKey: r.company_key != null ? Number(r.company_key) : null,
        amount: Number(r.amount),
        paymentMode: r.payment_mode_code ?? '',
        modeCategory: r.payment_mode_category,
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

  // ───────────────────────── internals ─────────────────────────

  // The original CNV is the only voucher. Cashier-routed CNVs remain drafts
  // until payment confirmation, when PostingService posts that same journal.

}