// src/modules/accounting/sales-credit-note/services/credit-note-refund.service.ts
import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException,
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
import { CreditNoteRefundListQueryDto, PayCashRefundDto } from '../dto/credit-note-refund.dto';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const ymd = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export interface RefundCreateResult {
  refundId: number;
  status: 'PENDING' | 'PAID';
  modeCategory: string;
  paymentJournalEntryId?: number;
}

@Injectable()
export class CreditNoteRefundService {
  private readonly logger = new Logger(CreditNoteRefundService.name);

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
   * Cash       -> PENDING row; the cashier pays it later.
   * Non-cash   -> paid immediately (Dr customer / Cr bank ledger).
   */
  async createFromCreditNote(
    p: {
      note: any;
      refund?: CreditNoteRefundDto;
      lines: PostCreditNoteDto['lines'];
      cnJournalId: number;
      entryDate: Date;
      actorName: string;
    },
    qr: QueryRunner,
  ): Promise<RefundCreateResult> {
    const { note, refund, lines } = p;
    if (!refund?.payment_mode_id) {
      throw new BadRequestException('Select the refund payment mode for a Direct Payment credit note.');
    }

    const amount = round2(Number(note.final_amount ?? 0));
    const mode = await this.modeRules.getActiveMode(refund.payment_mode_id);

    // The line that credits the customer for the full amount is what the refund will clear.
    const customerLine = lines.find(
      (l) => Number(l.credit) > 0 && Math.abs(Number(l.credit) - amount) < 0.01,
    );
    if (!customerLine) {
      throw new BadRequestException(
        `Direct Payment needs one credit line of ${amount.toFixed(2)} (the customer / refund account).`,
      );
    }
    const refundAccountId = Number(customerLine.account_id);

    let ledgerId: number | null = null;
    let bankId: number | null = null;
    let bankName = refund.bank_name?.trim() || null;

    if (mode.category !== 'CASH') {
      ledgerId = Number(refund.ledger_account_id ?? mode.ledgerAccountId ?? 0) || null;
      if (!ledgerId) throw new BadRequestException(`Select the bank ledger for ${mode.name}.`);

      const banks = await this.arService.getMappedBanks();
      const bank = banks.find((b: any) => Number(b.ledger_account_id) === ledgerId);
      if (!bank && ledgerId !== mode.ledgerAccountId) {
        throw new BadRequestException('Selected ledger is not an active mapped bank ledger.');
      }
      bankId = bank ? Number(bank.bank_id) : null;
      bankName = bankName ?? bank?.bank_name ?? null;

      this.modeRules.validateInput(mode, {
        bankId,
        referenceNo: refund.reference_no,
        bankName,
        chequeNo: refund.cheque_no,
        chequeDate: refund.cheque_date,
      });
      if (ledgerId === refundAccountId) {
        throw new BadRequestException(
          'The customer credit line and the bank ledger must be different accounts.',
        );
      }
    }

    const ins: any = await qr.query(
      `INSERT INTO sales_credit_note_refunds
       (credit_note_id, credit_note_no, credit_note_date, sales_invoice_id, sales_invoice_no,
        client_id, client_name, company_key, amount, cn_journal_entry_id, refund_account_id,
        payment_mode_id, payment_mode_code, payment_mode_category, status,
        bank_id, bank_name, reference_no, cheque_no, cheque_date, narration, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,?,?,?,?,?,?)`,
      [
        note.credit_note_id, note.credit_note_no ?? null,
        note.credit_note_date ? ymd(new Date(note.credit_note_date)) : null,
        note.sales_invoice_id ?? null, note.sales_invoice_no ?? null,
        note.client_id ?? null, note.client_name ?? null, note.company_key ?? null,
        amount, p.cnJournalId, refundAccountId,
        mode.id, mode.code, mode.category,
        bankId, bankName, refund.reference_no?.trim() || null,
        refund.cheque_no?.trim() || null, refund.cheque_date ?? null,
        refund.narration?.trim() || null, p.actorName,
      ],
    );
    const refundId = Number(ins.insertId);

    if (mode.category === 'CASH') {
      return { refundId, status: 'PENDING', modeCategory: 'CASH' };
    }

    const row = { ...(await this.getRow(refundId, qr)) };
    const settled = await this.settle(
      row, ledgerId!, ymd(p.entryDate), `Refund of credit note ${row.credit_note_no} via ${mode.name}`, qr,
    );
    await qr.query(
      `UPDATE sales_credit_note_refunds
          SET status='PAID', ledger_account_id=?, payment_journal_entry_id=?, payment_voucher_number=?,
              paid_by_name=?, paid_at=NOW()
        WHERE id=?`,
      [ledgerId, settled.journalId, settled.voucherNumber, p.actorName, refundId],
    );
    return { refundId, status: 'PAID', modeCategory: mode.category, paymentJournalEntryId: settled.journalId };
  }

  // ───────────────────────── cashier: pay cash ─────────────────────────

  async payCash(id: number, dto: PayCashRefundDto, user: any) {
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
      if (row.payment_mode_category !== 'CASH') {
        throw new BadRequestException('Only cash refunds are paid from the cashier.');
      }
      if (dto.paymentDate > new Date().toISOString().slice(0, 10) && dto.paymentDate > ymd(new Date())) {
        throw new BadRequestException('Payment date cannot be in the future.');
      }

      const ledgerId = await this.arService.resolveCashLedgerId(dto.ledgerAccountId);
      if (ledgerId === Number(row.refund_account_id)) {
        throw new BadRequestException('Cash ledger cannot be the same as the customer refund account.');
      }

      const narration =
        dto.narration?.trim() || `Cash refund - Credit Note ${row.credit_note_no} - ${row.client_name ?? ''}`;

      const cashTxId = await this.cashTxRepo.insert(
        {
          source_type: 'SALES_CREDIT_NOTE',
          direction: 'OUT',
          source_id: Number(row.id),
          source_ref: row.credit_note_no,
          company_key: row.company_key != null ? Number(row.company_key) : null,
          payment_date: dto.paymentDate,
          amount: Number(row.amount),
          currency_code: 'BIF',
          local_currency: 'BIF',
          exchange_rate: 1,
          local_amount: Number(row.amount),
          narration,
          receiver_name: dto.receiverName.trim(),
          paid_by: actor.id,
          ledger_account_id: ledgerId,
          payment_mode_id: Number(row.payment_mode_id), // keeps cash handover maths correct
        },
        qr,
      );

      const settled = await this.settle(row, ledgerId, dto.paymentDate, narration, qr);
      await this.cashTxRepo.attachJournal(cashTxId, settled.journalId, settled.voucherNumber, qr);

      await qr.query(
        `UPDATE sales_credit_note_refunds
            SET status='PAID', ledger_account_id=?, receiver_name=?, cash_transaction_id=?,
                payment_journal_entry_id=?, payment_voucher_number=?, paid_by=?, paid_by_name=?, paid_at=NOW()
          WHERE id=?`,
        [ledgerId, dto.receiverName.trim(), cashTxId, settled.journalId, settled.voucherNumber,
         actor.id, actor.name, id],
      );

      await qr.commitTransaction();
      return {
        success: true,
        message: `Cash refund for ${row.credit_note_no} recorded.`,
        data: { refundId: id, cashTransactionId: cashTxId, journalEntryId: settled.journalId },
      };
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  }

  // ───────────────────────── list ─────────────────────────

  async list(q: CreditNoteRefundListQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: string[] = ['1=1'];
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
        `SELECT * FROM sales_credit_note_refunds WHERE ${listWhere}
          ORDER BY id DESC LIMIT ? OFFSET ?`,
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
        amount: Number(r.amount),
        paymentMode: r.payment_mode_code ?? '',
        modeCategory: r.payment_mode_category,
        status: r.status,
        receiverName: r.receiver_name ?? null,
        paidByName: r.paid_by_name ?? null,
        paidAt: r.paid_at ?? null,
        cashTransactionId: r.cash_transaction_id != null ? Number(r.cash_transaction_id) : null,
        voucherNumber: r.payment_voucher_number ?? null,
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

  private async getRow(id: number, qr: QueryRunner) {
    const [row] = await qr.query(`SELECT * FROM sales_credit_note_refunds WHERE id = ?`, [id]);
    return row;
  }

  /** Dr customer / refund account, Cr cash-or-bank ledger + AR sub-ledger line. */
  private async settle(
    row: any, ledgerId: number, date: string, narration: string, qr: QueryRunner,
  ): Promise<{ journalId: number; voucherNumber: string | null }> {
    const amount = Number(row.amount);
    const journal: any = await this.postingService.createManualJournal(
      {
        referenceType: 'SALES_CREDIT_NOTE_REFUND',
        referenceId: Number(row.id),
        referenceNo: row.credit_note_no ?? '',
        date: new Date(date),
        companyKey: row.company_key != null ? String(row.company_key) : undefined,
        narration,
        lines: [
          { accountId: Number(row.refund_account_id), debit: amount, credit: 0, narration },
          { accountId: ledgerId, debit: 0, credit: amount, narration },
        ],
      },
      qr,
    );
    if (!journal?.id) throw new Error(`No journal returned for credit note refund ${row.id}`);

    // Sub-ledger: the credit note credited the customer, the refund debits it back.
    await this.ledgerRepo.createEntry(
      {
        client_id: row.client_id,
        company_key: row.company_key != null ? String(row.company_key) : undefined,
        entry_date: new Date(date),
        debit: amount,
        credit: 0,
        source_type: 'CREDIT_NOTE_REFUND' as any,
        source_id: Number(row.id),
        particulars: `Refund of Credit Note ${row.credit_note_no}`,
        description: narration,
        journal_entry_id: journal.id,
        voucher_number: journal.voucher_number ?? row.credit_note_no,
      } as any,
      qr,
    );
    return { journalId: Number(journal.id), voucherNumber: journal.voucher_number ?? null };
  }
}