// src/modules/accounting/sales-credit-note/services/credit-note-refund.service.ts
import {
  BadRequestException, ConflictException, Injectable, NotFoundException, Inject, forwardRef,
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
import { CreateCreditNotePaymentVoucherDto, CreditNoteRefundListQueryDto, PayCreditNoteRefundDto } from '../dto/credit-note-refund.dto';
import { ARDebtorAccountRepository } from '../../ar/repositories/ar-debtor-account.repository';
import { CreditNoteSyncService } from './credit-note-sync.service';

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
    @InjectDataSource('sales') private readonly salesDs: DataSource, // Sales DB
    private readonly postingService: PostingService,
    private readonly modeRules: PaymentModeRulesService,
    private readonly arService: ARService,
    private readonly ledgerRepo: ARLedgerRepository,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly cashierService: CashierService,
    @Inject(forwardRef(() => CreditNoteSyncService))
    private readonly creditNoteSyncService: CreditNoteSyncService,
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

  // Cashier creates a deferred Credit Note Voucher. Accounts performs final GL posting.

  /**
   * Cashier-first flow for approved Direct Payment credit notes.
   * The request uses the Sales credit_note_id. A refund workflow row is
   * created/reused inside the Accounts transaction; Cashier does not need
   * a prior Accounts initialization step.
   */

  /**
   * Read-only Cashier preview. Uses the same source credit-note reversal,
   * payment-mode validation and selected ledger resolution as voucher creation.
   * Does not create refund rows, journals or cash transactions.
   */
  async previewPaymentVoucherForCreditNote(
    creditNoteId: number,
    dto: CreateCreditNotePaymentVoucherDto,
  ) {
    const [source] = await this.salesDs.query(
      `SELECT cn.credit_note_id, cn.credit_note_no, cn.sales_invoice_id, cn.client_id,
              cn.company_key, cn.final_amount, cn.approval_status, cn.payment_mode_category,
              cn.journal_entry_id, cn.accounting_posted, cm.client_name
         FROM credit_note cn
         LEFT JOIN client_master cm ON cm.client_id = cn.client_id
        WHERE cn.credit_note_id = ? LIMIT 1`,
      [creditNoteId],
    );
    if (!source) throw new NotFoundException('Sales credit note not found.');
    if (String(source.approval_status || '').trim().toUpperCase() !== 'APPROVED') {
      throw new BadRequestException('Only approved credit notes can be previewed.');
    }
    const category = String(source.payment_mode_category || '').trim().toUpperCase().replace(/[\s_-]/g, '');
    if (category !== 'DIRECTPAYMENT') {
      throw new BadRequestException('Only Direct Payment credit notes can be previewed from Cashier.');
    }
    const amount = round2(Number(source.final_amount || 0));
    if (amount <= 0) throw new BadRequestException('Credit note amount must be greater than zero.');

    const mode = await this.modeRules.getActiveMode(dto.paymentModeId, true);
    const modeInput = {
      bankId: dto.bankId ?? null, bankName: dto.bankName?.trim() || null,
      ledgerAccountId: dto.ledgerAccountId ?? null, referenceNo: dto.referenceNo?.trim() || null,
      chequeNo: dto.chequeNo?.trim() || null, chequeDate: dto.chequeDate ?? null,
    };
    this.modeRules.validateInput(mode, modeInput);
    const ledgerId = await this.modeRules.resolveLedgerId(mode, modeInput);
    if (!ledgerId) throw new BadRequestException('Select a valid cash or bank ledger.');

    const accounting = await this.creditNoteSyncService.getAccountingPreview(creditNoteId);
    if (!accounting?.totals?.isBalanced || !Array.isArray(accounting.accountingPreview)) {
      throw new BadRequestException('Credit Note accounting preview is incomplete or unbalanced.');
    }
    const sourceLines = accounting.accountingPreview.map((line: any) => ({
      accountId: Number(line.account_id),
      debit: line.entry_type === 'DEBIT' ? Number(line.amount) : 0,
      credit: line.entry_type === 'CREDIT' ? Number(line.amount) : 0,
      narration: String(line.description || `Credit Note ${source.credit_note_no}`),
    }));
    const refundIndex = sourceLines.findIndex(
      (line: any) => line.credit > 0 && Math.abs(line.credit - amount) < 0.01,
    );
    if (refundIndex < 0) {
      throw new BadRequestException('Could not identify the refund-side credit line in the credit-note preview.');
    }
    const refundLedgerId = Number(sourceLines[refundIndex].accountId);
    const lines = source.journal_entry_id
      ? [
          { accountId: refundLedgerId, debit: amount, credit: 0, narration: `Refund to ${source.client_name || 'customer'} - ${source.credit_note_no}` },
          { accountId: Number(ledgerId), debit: 0, credit: amount, narration: `Refund through ${mode.code} - ${source.credit_note_no}` },
        ]
      : sourceLines.map((line: any, index: number) => index === refundIndex
          ? { ...line, accountId: Number(ledgerId), narration: `Refund through ${mode.code} - ${source.credit_note_no}` }
          : line);

    const ids = [...new Set(lines.map((line: any) => Number(line.accountId)).filter((id: number) => Number.isInteger(id) && id > 0))];
    const ledgerRows = ids.length
      ? await this.ds.query(
          `SELECT id, code, name FROM chart_of_accounts WHERE id IN (${ids.map(() => '?').join(',')})`,
          ids,
        )
      : [];
    const ledgerMap = new Map(ledgerRows.map((l: any) => [Number(l.id), l]));
    const result = lines.map((line: any) => {
      const ledger: any = ledgerMap.get(Number(line.accountId));
      if (!ledger) throw new BadRequestException(`Ledger account ${line.accountId} could not be resolved.`);
      return {
        accountId: Number(line.accountId), accountCode: ledger.code, accountName: ledger.name,
        debit: Number(line.debit || 0), credit: Number(line.credit || 0), narration: line.narration,
      };
    });
    const totalDebit = result.reduce((sum: number, line: any) => sum + line.debit, 0);
    const totalCredit = result.reduce((sum: number, line: any) => sum + line.credit, 0);
    return {
      success: true,
      data: {
        creditNoteId, creditNoteNo: source.credit_note_no, paymentMode: mode.code,
        paymentModeCategory: mode.category, ledgerAccountId: Number(ledgerId),
        amount, lines: result, totalDebit, totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
        postsImmediately: mode.category === 'CASH',
        approvalRequired: mode.category !== 'CASH',
      },
    };
  }

  async createPaymentVoucherForCreditNote(
    creditNoteId: number,
    dto: CreateCreditNotePaymentVoucherDto,
    user: any,
  ) {
    const actor = await this.cashierService.resolveActor(user);
    const [source] = await this.salesDs.query(
      `SELECT cn.credit_note_id, cn.credit_note_no,
              DATE_FORMAT(cn.credit_note_date, '%Y-%m-%d') AS credit_note_date,
              cn.sales_invoice_id, cn.client_id, cn.company_key, cn.final_amount,
              cn.approval_status, cn.payment_mode_category, cn.journal_entry_id, cn.accounting_posted,
              sh.sales_inv_no AS sales_invoice_no, cm.client_name
         FROM credit_note cn
         LEFT JOIN sales_head sh ON sh.sales_inv_id = cn.sales_invoice_id
         LEFT JOIN client_master cm ON cm.client_id = cn.client_id
        WHERE cn.credit_note_id = ?
        LIMIT 1`,
      [creditNoteId],
    );
    if (!source) throw new NotFoundException('Sales credit note not found.');
    if (String(source.approval_status || '').trim().toUpperCase() !== 'APPROVED') {
      throw new BadRequestException('Only approved credit notes can be paid.');
    }
    const category = String(source.payment_mode_category || '')
      .trim().toUpperCase().replace(/[\s_-]/g, '');
    if (category !== 'DIRECTPAYMENT') {
      throw new BadRequestException('Only Direct Payment credit notes can be paid from Cashier.');
    }
    const amount = round2(Number(source.final_amount || 0));
    if (amount <= 0) throw new BadRequestException('Credit note amount must be greater than zero.');
    if (!source.client_id || source.company_key == null) {
      throw new BadRequestException('Credit note is missing its customer or company mapping.');
    }

    // Reuse the same invoice-derived accounting preview as the Sales Credit
    // Note accounting screen. For an unposted credit note, these reversal
    // lines are included in the Cashier voucher so the payment is balanced
    // without requiring Accounts to pre-create a refund workflow.
    const preview = await this.creditNoteSyncService.getAccountingPreview(creditNoteId);
    if (!preview?.totals?.isBalanced || !Array.isArray(preview.accountingPreview)) {
      throw new BadRequestException('Credit Note accounting preview is incomplete or unbalanced.');
    }
    const originalCreditLines = preview.accountingPreview.map((line: any) => ({
      accountId: Number(line.account_id),
      debit: line.entry_type === 'DEBIT' ? Number(line.amount) : 0,
      credit: line.entry_type === 'CREDIT' ? Number(line.amount) : 0,
      narration: String(line.description || `Credit Note ${source.credit_note_no}`),
    }));
    // The first full-amount credit line is the refund side of the credit-note
    // reversal. For an unposted Direct Payment note, Cashier's selected
    // payment ledger replaces this line; it must not be duplicated with an
    // additional Dr refund-ledger / Cr bank pair.
    const refundCreditLineIndex = originalCreditLines.findIndex(
      (line: any) => line.credit > 0 && Math.abs(line.credit - amount) < 0.01,
    );
    if (refundCreditLineIndex < 0) {
      throw new BadRequestException('Could not identify the refund-side credit line in the credit-note preview.');
    }
    const refundCreditLine = originalCreditLines[refundCreditLineIndex];

    const mode = await this.modeRules.getActiveMode(dto.paymentModeId, true);
    const modeInput = {
      bankId: dto.bankId ?? null,
      bankName: dto.bankName?.trim() || null,
      ledgerAccountId: dto.ledgerAccountId ?? null,
      referenceNo: dto.referenceNo?.trim() || null,
      chequeNo: dto.chequeNo?.trim() || null,
      chequeDate: dto.chequeDate ?? null,
    };
    this.modeRules.validateInput(mode, modeInput);
    const ledgerId = await this.modeRules.resolveLedgerId(mode, modeInput);
    if (!ledgerId) {
      throw new BadRequestException('Select a valid cash or bank ledger for the selected payment mode.');
    }

    // If the credit-note reversal has not yet been posted, replace its
    // refund-side credit ledger with the exact Cash/Bank ledger selected by
    // Cashier. If the reversal is already posted, create only the settlement
    // pair against the original refund-side ledger.
    const hasExistingCreditNoteJournal = !!source.journal_entry_id;
    const originalRefundLedgerId = Number(refundCreditLine.accountId);
    if (hasExistingCreditNoteJournal && (!Number.isInteger(originalRefundLedgerId) || originalRefundLedgerId <= 0)) {
      throw new BadRequestException('Customer/refund ledger is unresolved on the posted credit note.');
    }
    const customerLedgerId = Number.isInteger(originalRefundLedgerId) && originalRefundLedgerId > 0
      ? originalRefundLedgerId
      : Number(ledgerId);

    const journalLines = hasExistingCreditNoteJournal
      ? [
          {
            accountId: customerLedgerId,
            debit: amount,
            credit: 0,
            narration: `Refund to ${source.client_name || 'customer'} - ${source.credit_note_no}`,
          },
          {
            accountId: Number(ledgerId),
            debit: 0,
            credit: amount,
            narration: `Refund through ${mode.code} - ${source.credit_note_no}`,
          },
        ]
      : originalCreditLines.map((line: any, index: number) => index === refundCreditLineIndex
          ? {
              ...line,
              accountId: Number(ledgerId),
              narration: `Refund through ${mode.code} - ${source.credit_note_no}`,
            }
          : line);

    if (journalLines.some((line: any) => !Number.isInteger(Number(line.accountId)) || Number(line.accountId) <= 0)) {
      throw new BadRequestException('Credit Note accounting preview contains an unresolved ledger account. Check the remaining credit-note ledger mappings.');
    }

    const qr = this.ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const [refund] = await qr.query(
        `SELECT * FROM sales_credit_note_refunds
          WHERE credit_note_id = ?
          ORDER BY id DESC LIMIT 1 FOR UPDATE`,
        [creditNoteId],
      );

      if (refund?.payment_journal_entry_id) {
        throw new ConflictException('A Credit Note Voucher has already been created for this credit note.');
      }
      if (refund && String(refund.status).toUpperCase() !== 'PENDING') {
        throw new ConflictException('This credit note refund is no longer pending.');
      }

      let refundId: number;
      if (!refund) {
        const inserted: any = await qr.query(
          `INSERT INTO sales_credit_note_refunds
           (credit_note_id, credit_note_no, credit_note_date, sales_invoice_id, sales_invoice_no,
            client_id, client_name, company_key, amount, cn_journal_entry_id, refund_account_id,
            payment_mode_id, payment_mode_code, payment_mode_category, cashier_payee, status,
            ledger_account_id, bank_id, bank_name, reference_no, cheque_no, cheque_date,
            receiver_name, narration, created_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'PENDING',?,?,?,?,?,?,?,?,?)`,
          [
            Number(source.credit_note_id), source.credit_note_no ?? null, source.credit_note_date ?? null,
            source.sales_invoice_id ?? null, source.sales_invoice_no ?? null,
            Number(source.client_id), source.client_name ?? null, Number(source.company_key),
            amount, source.journal_entry_id ?? null, customerLedgerId,
            mode.id, mode.code, mode.category, Number(ledgerId), dto.bankId ?? null,
            modeInput.bankName, modeInput.referenceNo, modeInput.chequeNo, modeInput.chequeDate,
            dto.receiverName.trim(), dto.narration?.trim() || null, actor.name,
          ],
        );
        refundId = Number(inserted.insertId);
      } else {
        refundId = Number(refund.id);
        await qr.query(
          `UPDATE sales_credit_note_refunds
              SET refund_account_id=?, cashier_payee=1
            WHERE id=? AND payment_journal_entry_id IS NULL AND status='PENDING'`,
          [customerLedgerId, refundId],
        );
      }

      // Refund payment: Dr customer/debtor, Cr selected cash/bank.
      const narration = dto.narration?.trim()
        || `Refund of Credit Note ${source.credit_note_no} to ${dto.receiverName.trim()}`;
      const journal = await this.postingService.createManualJournal({
        referenceType: 'SALES_CREDIT_NOTE_VOUCHER',
        referenceId: Number(source.credit_note_id),
        referenceNo: source.credit_note_no || `CN-${creditNoteId}`,
        date: dateOnlyAsDate(ymd(new Date())),
        companyKey: String(source.company_key),
        companyId: Number(source.company_key),
        narration,
        // Persist exactly the lines Cashier selected. An unposted credit
        // note uses its reversal lines with the refund-side credit replaced
        // by the selected payment ledger. A previously posted credit note
        // uses only the Dr refund ledger / Cr selected cash-bank settlement.
        lines: journalLines,
        // Cash refunds post immediately. Non-cash instruments remain deferred
        // for Accounts review and approval.
        deferPosting: mode.category !== 'CASH',
        voucherType: 'CREDIT_NOTE',
      }, qr);

      const cashTransactionId = await this.cashTxRepo.insert({
        source_type: 'SALES_CREDIT_NOTE',
        direction: 'OUT',
        source_id: refundId,
        source_ref: source.credit_note_no ?? `CN-${creditNoteId}`,
        company_key: Number(source.company_key),
        payment_date: ymd(new Date()),
        amount,
        currency_code: 'BIF',
        local_currency: 'BIF',
        exchange_rate: 1,
        local_amount: amount,
        narration,
        receiver_name: dto.receiverName.trim(),
        paid_by: actor.id,
        status: mode.category === 'CASH' ? 'CASH_PAID' : 'PENDING_APPROVAL',
        ledger_account_id: Number(ledgerId),
        payment_mode_id: mode.id,
        reference_no: modeInput.referenceNo,
        instrument_date: modeInput.chequeDate,
        clearance_status: mode.category === 'CHEQUE' ? 'PENDING' : 'NOT_REQUIRED',
      }, qr);

      if (mode.category === 'CASH') {
        // Cash is the only Direct Payment mode that bypasses Accounts approval.
        // The manual journal was created with deferPosting=false above.
        await this.cashTxRepo.attachJournal(
          Number(cashTransactionId),
          Number(journal.id),
          journal.voucher_number ?? null,
          qr,
        );
      }

      await qr.query(
        `UPDATE sales_credit_note_refunds
            SET payment_mode_id=?, payment_mode_code=?, payment_mode_category=?,
                cashier_payee=1, ledger_account_id=?, bank_id=?, bank_name=?,
                reference_no=?, cheque_no=?, cheque_date=?, receiver_name=?, narration=?,
                cash_transaction_id=?, payment_journal_entry_id=?, payment_voucher_number=?,
                cn_journal_entry_id=CASE WHEN ?='CASH' THEN COALESCE(cn_journal_entry_id, ?) ELSE cn_journal_entry_id END,
                status=CASE WHEN ?='CASH' THEN 'PAID' ELSE 'PENDING' END,
                paid_by=CASE WHEN ?='CASH' THEN ? ELSE paid_by END,
                paid_by_name=CASE WHEN ?='CASH' THEN ? ELSE paid_by_name END,
                paid_at=CASE WHEN ?='CASH' THEN NOW() ELSE paid_at END
          WHERE id=? AND status='PENDING'`,
        [
          mode.id, mode.code, mode.category, Number(ledgerId), dto.bankId ?? null,
          modeInput.bankName, modeInput.referenceNo, modeInput.chequeNo, modeInput.chequeDate,
          dto.receiverName.trim(), narration, cashTransactionId, journal.id, journal.voucher_number,
          mode.category, journal.id, mode.category, mode.category, actor.id, mode.category, actor.name,
          mode.category, refundId,
        ],
      );

      const syncSalesSourceAfterCommit = mode.category === 'CASH' && !source.journal_entry_id;

      const previewAccountIds = [...new Set(journalLines.map((line: any) => Number(line.accountId)).filter((id: number) => Number.isInteger(id) && id > 0))];
      const previewAccounts = previewAccountIds.length
        ? await qr.query(
            `SELECT id, code, name FROM chart_of_accounts WHERE id IN (${previewAccountIds.map(() => '?').join(',')})`,
            previewAccountIds,
          )
        : [];
      const previewAccountMap = new Map(previewAccounts.map((account: any) => [Number(account.id), account]));
      await qr.commitTransaction();
      if (syncSalesSourceAfterCommit) {
        // Cross-datasource sync is best-effort after the Accounts journal has
        // committed, so a Sales DB issue cannot roll back or misreport the GL post.
        try {
          await this.salesDs.query(
            `UPDATE credit_note
                SET accounting_posted=1, accounting_posted_at=NOW(), journal_entry_id=?
              WHERE credit_note_id=?`,
            [Number(journal.id), Number(source.credit_note_id)],
          );
        } catch {
          // The Accounts journal is posted; Sales-side status can be reconciled separately.
        }
      }
      const isCash = mode.category === 'CASH';
      return {
        success: true,
        message: isCash
          ? `Cash Credit Note Voucher ${journal.voucher_number} created and posted to the General Ledger.`
          : `Credit Note Voucher ${journal.voucher_number} created and sent to Accounts for review.`,
        data: {
          refundId,
          creditNoteId: Number(source.credit_note_id),
          cashTransactionId,
          paymentJournalEntryId: Number(journal.id),
          paymentVoucherNumber: journal.voucher_number,
          status: isCash ? 'PAID' : 'PENDING',
          posted: isCash,
          accountingPreview: journalLines.map((line: any) => {
            const account: any = previewAccountMap.get(Number(line.accountId));
            return {
              accountId: Number(line.accountId),
              accountCode: account?.code ?? null,
              accountName: account?.name ?? null,
              debit: Number(line.debit) || 0,
              credit: Number(line.credit) || 0,
              narration: line.narration,
            };
          }),
        },
      };
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  }

  async createPaymentVoucher(id: number, dto: CreateCreditNotePaymentVoucherDto, user: any) {
    const actor = await this.cashierService.resolveActor(user);
    const qr = this.ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const [row] = await qr.query(
        `SELECT * FROM sales_credit_note_refunds WHERE id = ? FOR UPDATE`, [id],
      );
      if (!row) throw new NotFoundException('Credit note refund not found.');
      if (row.status !== 'PENDING') throw new ConflictException('This credit note payment is no longer pending.');
      if (Number(row.cashier_payee) !== 1) throw new BadRequestException('This credit note is not configured for Cashier payment.');
      if (row.payment_journal_entry_id) throw new ConflictException('A Credit Note Voucher has already been created for this credit note.');

      const mode = await this.modeRules.getActiveMode(dto.paymentModeId, true);
      const modeInput = {
        bankId: dto.bankId ?? null,
        bankName: dto.bankName?.trim() || null,
        referenceNo: dto.referenceNo?.trim() || null,
        chequeNo: dto.chequeNo?.trim() || null,
        chequeDate: dto.chequeDate ?? null,
      };
      this.modeRules.validateInput(mode, modeInput);
      let ledgerId: number | null = dto.ledgerAccountId ?? mode.ledgerAccountId ?? null;
      if (mode.category === 'BANK') {
        const mapped = await this.modeRules.resolveLedgerId(mode, modeInput);
        ledgerId = mapped;
      }
      if (!ledgerId) {
        throw new BadRequestException('Select a ledger mapped to the selected payment mode.');
      }

      // Refund payment: Dr customer/debtor, Cr selected cash/bank.
      const customerLedgerId = Number(row.refund_account_id || 0);
      if (!customerLedgerId) {
        throw new BadRequestException('Customer debtor ledger mapping is missing for this credit note.');
      }
      const journalLines = [
        {
          accountId: customerLedgerId,
          debit: Number(row.amount),
          credit: 0,
          narration: `Refund to ${row.client_name || 'customer'} - ${row.credit_note_no}`,
        },
        {
          accountId: Number(ledgerId),
          debit: 0,
          credit: Number(row.amount),
          narration: `Refund through ${mode.code} - ${row.credit_note_no}`,
        },
      ];
      const narration = dto.narration?.trim() || `Refund of Credit Note ${row.credit_note_no} to ${dto.receiverName.trim()}`;
      const voucher = await this.postingService.createManualJournal({
        referenceType: 'SALES_CREDIT_NOTE_VOUCHER',
        referenceId: Number(row.credit_note_id),
        referenceNo: row.credit_note_no || `CN-${row.credit_note_id}`,
        date: dateOnlyAsDate(ymd(new Date())),
        companyKey: row.company_key != null ? String(row.company_key) : undefined,
        companyId: row.company_key != null ? Number(row.company_key) : undefined,
        narration,
        lines: journalLines,
        deferPosting: true,
        voucherType: 'CREDIT_NOTE',
      }, qr);

      await qr.query(
        `UPDATE sales_credit_note_refunds
            SET payment_mode_id=?, payment_mode_code=?, payment_mode_category=?,
                ledger_account_id=?, bank_id=?, bank_name=?, reference_no=?, cheque_no=?, cheque_date=?,
                receiver_name=?, narration=?, payment_journal_entry_id=?, payment_voucher_number=?
          WHERE id=? AND status='PENDING'`,
        [mode.id, mode.code, mode.category, ledgerId, dto.bankId ?? null,
          modeInput.bankName, modeInput.referenceNo, modeInput.chequeNo, modeInput.chequeDate,
          dto.receiverName.trim(), narration, voucher.id, voucher.voucher_number, id],
      );
      await qr.commitTransaction();
      return {
        success: true,
        message: `Credit Note Voucher ${voucher.voucher_number} created and sent to Accounts for review. General Ledger has not been posted.`,
        data: { refundId: id, paymentJournalEntryId: voucher.id, creditNoteVoucherNumber: voucher.voucher_number, status: 'PENDING' },
      };
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  }


  // Accounts queue: Cashier-created Credit Note Vouchers awaiting accounting review.
  async listDirectPaymentRequests() {
    return this.ds.query(
      `SELECT r.id, r.credit_note_id, r.credit_note_no, r.credit_note_date,
              r.sales_invoice_no, r.client_name, r.company_key, r.amount,
              r.payment_mode_code, r.payment_mode_category, r.payment_mode_id,
              r.ledger_account_id, r.bank_name, r.reference_no, r.cheque_no,
              r.cheque_date, r.receiver_name, r.narration, r.payment_voucher_number AS credit_note_voucher_number,
              r.payment_journal_entry_id, r.created_by, r.created_at,
              j.is_posted
         FROM sales_credit_note_refunds r
         LEFT JOIN journal_entries j ON j.id = r.payment_journal_entry_id
        WHERE r.payment_journal_entry_id IS NOT NULL
          AND COALESCE(j.is_posted, 0) = 0
        ORDER BY r.created_at DESC, r.id DESC`,
    );
  }

  async getDirectPaymentRequestReview(id: number) {
    const [row] = await this.ds.query(
      `SELECT r.*, j.date AS voucher_date, j.description AS voucher_description,
              j.voucher_number, j.is_posted
         FROM sales_credit_note_refunds r
         INNER JOIN journal_entries j ON j.id = r.payment_journal_entry_id
        WHERE r.id = ?`, [id],
    );
    if (!row) throw new NotFoundException('Direct payment request not found.');
    if (Number(row.is_posted) === 1) throw new ConflictException('This Credit Note Voucher is already posted.');
    const [storedLines, accounts, invoiceVoucher] = await Promise.all([
      this.ds.query(
        `SELECT jl.id, jl.account_id, coa.code AS account_code, coa.name AS account_name,
                jl.debit, jl.credit, jl.line_description AS narration
           FROM journal_lines jl LEFT JOIN chart_of_accounts coa ON coa.id = jl.account_id
          WHERE jl.journal_id = ? ORDER BY jl.id`, [row.payment_journal_entry_id]),
      this.ds.query(
        `SELECT id, code, name FROM chart_of_accounts
          WHERE is_active = 1 AND allow_posting = 1 AND is_group = 0 ORDER BY code`),
      row.credit_note_id
        ? this.creditNoteSyncService.getInvoiceVoucherForCreditNote(Number(row.credit_note_id)).catch(() => null)
        : Promise.resolve(null),
    ]);

    // A refund is Dr customer/debtor and Cr selected cash/bank. New Cashier
    // vouchers may also contain the original credit-note reversal lines when
    // that source note did not yet have its own journal. Preserve those lines
    // whenever the selected payout ledger is already present on the credit side.
    // Legacy malformed vouchers retain the two-line repair fallback below.
    let lines = storedLines.map((l: any) => ({
      ...l, debit: Number(l.debit), credit: Number(l.credit),
    }));
    const selectedLedgerId = Number(row.ledger_account_id || 0);
    const hasSelectedSettlementLedger = selectedLedgerId > 0 && lines.some(
      (line: any) => Number(line.account_id) === selectedLedgerId && Number(line.credit) > 0,
    );
    if (!hasSelectedSettlementLedger && selectedLedgerId > 0) {
      const customerLedgerId = Number(row.refund_account_id || 0);
      const amount = Number(row.amount || 0);
      const customerLedger = accounts.find((a: any) => Number(a.id) === customerLedgerId);
      const settlementLedger = accounts.find((a: any) => Number(a.id) === selectedLedgerId);
      if (customerLedgerId > 0 && amount > 0 && customerLedger && settlementLedger) {
        lines = [
          {
            id: undefined,
            account_id: customerLedgerId,
            account_code: customerLedger.code,
            account_name: customerLedger.name,
            debit: amount,
            credit: 0,
            narration: `Refund to ${row.client_name || 'customer'} - ${row.credit_note_no}`,
          },
          {
            id: undefined,
            account_id: selectedLedgerId,
            account_code: settlementLedger.code,
            account_name: settlementLedger.name,
            debit: 0,
            credit: amount,
            narration: `Refund through ${row.payment_mode_code || 'selected payment mode'} - ${row.credit_note_no}`,
          },
        ];
      }
    }
    return {
      request: row,
      lines,
      accounts,
      // Read-only source context for Accounts: the Sales Credit Note and the
      // posted Sales Invoice voucher it was raised against. The invoice
      // journal is never modified by the review workflow.
      credit_note: {
        credit_note_id: row.credit_note_id,
        credit_note_no: row.credit_note_no,
        credit_note_date: row.credit_note_date,
        sales_invoice_no: row.sales_invoice_no,
        client_name: row.client_name,
        amount: Number(row.amount || 0),
        payment_mode_code: row.payment_mode_code,
        payment_mode_category: row.payment_mode_category,
        receiver_name: row.receiver_name,
        bank_name: row.bank_name,
        reference_no: row.reference_no,
        cheque_no: row.cheque_no,
        cheque_date: row.cheque_date,
        narration: row.narration,
      },
      invoice_voucher: invoiceVoucher,
    };
  }

  async updateDirectPaymentRequestDetails(id: number, dto: any, _user: any) {
    const allowedFields = [
      'bank_name',
      'reference_no',
      'cheque_no',
      'cheque_date',
      'receiver_name',
      'narration',
    ] as const;
    const changes = dto?.changes;
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
      throw new BadRequestException('Payment detail changes are required.');
    }
    const keys = Object.keys(changes);
    if (!keys.length || keys.some((key) => !allowedFields.includes(key as (typeof allowedFields)[number]))) {
      throw new BadRequestException('Only permitted payment detail fields can be updated.');
    }

    const maxLengths: Record<(typeof allowedFields)[number], number> = {
      bank_name: 150,
      reference_no: 100,
      cheque_no: 50,
      cheque_date: 10,
      receiver_name: 255,
      narration: 500,
    };
    const normalized: Record<string, string | null> = {};
    for (const key of keys) {
      const value = changes[key];
      if (value !== null && typeof value !== 'string') {
        throw new BadRequestException(`${key} must be a string or null.`);
      }
      const trimmed = typeof value === 'string' ? value.trim() : '';
      if (trimmed.length > maxLengths[key as (typeof allowedFields)[number]]) {
        throw new BadRequestException(`${key} exceeds its maximum length.`);
      }
      if (key === 'cheque_date' && trimmed) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
        if (!match) throw new BadRequestException('cheque_date must be a valid YYYY-MM-DD date.');
        const [year, month, day] = match.slice(1).map(Number);
        const parsed = new Date(Date.UTC(year, month - 1, day));
        if (
          parsed.getUTCFullYear() !== year ||
          parsed.getUTCMonth() + 1 !== month ||
          parsed.getUTCDate() !== day
        ) {
          throw new BadRequestException('cheque_date must be a valid YYYY-MM-DD date.');
        }
      }
      normalized[key] = trimmed || null;
    }

    const refundColumns: Record<string, string> = {
      bank_name: 'bank_name',
      reference_no: 'reference_no',
      cheque_no: 'cheque_no',
      cheque_date: 'cheque_date',
      receiver_name: 'receiver_name',
      narration: 'narration',
    };
    const cashColumns: Record<string, string> = {
      reference_no: 'reference_no',
      cheque_date: 'instrument_date',
      receiver_name: 'receiver_name',
      narration: 'narration',
    };
    const qr = this.ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const [row] = await qr.query(
        `SELECT r.id, r.cash_transaction_id, r.payment_journal_entry_id,
                r.status, j.is_posted
           FROM sales_credit_note_refunds r
           INNER JOIN journal_entries j ON j.id = r.payment_journal_entry_id
          WHERE r.id = ?
          FOR UPDATE`,
        [id],
      );
      if (!row) throw new NotFoundException('Direct payment request not found.');
      if (String(row.status).toUpperCase() !== 'PENDING' || Number(row.is_posted) === 1) {
        throw new ConflictException('Payment details can only be edited before the voucher is posted.');
      }

      const refundSet = keys.map((key) => `${refundColumns[key]} = ?`).join(', ');
      await qr.query(
        `UPDATE sales_credit_note_refunds SET ${refundSet} WHERE id = ?`,
        [...keys.map((key) => normalized[key]), id],
      );

      const cashKeys = keys.filter((key) => cashColumns[key]);
      if (row.cash_transaction_id && cashKeys.length) {
        const [cashTransaction] = await qr.query(
          `SELECT id, status FROM cash_transactions WHERE id = ? FOR UPDATE`,
          [row.cash_transaction_id],
        );
        if (!cashTransaction) throw new NotFoundException('Related cash transaction not found.');
        if (cashTransaction.status !== 'PENDING_APPROVAL') {
          throw new ConflictException('Payment details can only be edited while the cash transaction is pending approval.');
        }
        const cashSet = cashKeys.map((key) => `${cashColumns[key]} = ?`).join(', ');
        await qr.query(
          `UPDATE cash_transactions SET ${cashSet} WHERE id = ?`,
          [...cashKeys.map((key) => normalized[key]), row.cash_transaction_id],
        );
      }

      if (Object.prototype.hasOwnProperty.call(normalized, 'narration')) {
        await qr.query(
          `UPDATE journal_entries SET description = ? WHERE id = ? AND COALESCE(is_posted, 0) = 0`,
          [normalized.narration ?? '', row.payment_journal_entry_id],
        );
      }

      await qr.commitTransaction();
      return {
        success: true,
        message: 'Credit Note Voucher payment details updated. Amount, payment mode, accounting lines and ledger mappings were not changed.',
      };
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  async updateDirectPaymentRequestLines(id: number, lines: any[], user: any) {
    if (!Array.isArray(lines) || lines.length < 2) throw new BadRequestException('At least two accounting lines are required.');
    const actor = user?.username || user?.email || user?.name || 'Accounts';
    const qr = this.ds.createQueryRunner(); await qr.connect(); await qr.startTransaction();
    try {
      const [row] = await qr.query(
        `SELECT r.payment_journal_entry_id, r.refund_account_id, r.amount, r.ledger_account_id, j.is_posted
           FROM sales_credit_note_refunds r
           INNER JOIN journal_entries j ON j.id=r.payment_journal_entry_id
          WHERE r.id=? FOR UPDATE`,
        [id],
      );
      if (!row) throw new NotFoundException('Direct payment request not found.');
      if (Number(row.is_posted) === 1) throw new ConflictException('Posted voucher lines cannot be edited.');
      let debit = 0, credit = 0;
      for (const line of lines) {
        const accountId = Number(line.account_id);
        const d = Number(line.debit) || 0, c = Number(line.credit) || 0;
        if (!Number.isInteger(accountId) || accountId <= 0 || d < 0 || c < 0 || (d > 0 && c > 0) || (d <= 0 && c <= 0)) throw new BadRequestException('Each line needs a valid ledger and either a debit or credit amount.');
        const [coa] = await qr.query(`SELECT id FROM chart_of_accounts WHERE id=? AND is_active=1 AND allow_posting=1 AND is_group=0`, [accountId]);
        if (!coa) throw new BadRequestException(`Ledger ${accountId} is inactive or not postable.`);
        debit += d; credit += c;
      }
      if (Math.abs(debit-credit) > 0.01) throw new BadRequestException('Journal debit and credit totals must balance.');
      await qr.query(`DELETE FROM journal_lines WHERE journal_id=?`, [row.payment_journal_entry_id]);
      for (const line of lines) await qr.query(
        `INSERT INTO journal_lines (journal_id, account_id, debit, credit, line_description)
         VALUES (?,?,?,?,?)`, [row.payment_journal_entry_id, Number(line.account_id), Number(line.debit)||0, Number(line.credit)||0, String(line.narration || `Updated by ${actor}`).slice(0,500)]);
      // The payout ledger is the credit-side line for a refund. Exclude the
      // customer/refund ledger and require the full refund amount so other
      // credit-note reversal lines are not mistaken for the payout account.
      const settlementLine = lines.find((line: any) =>
        Number(line.credit) > 0 &&
        Number(line.account_id) !== Number(row.refund_account_id) &&
        Math.abs(Number(line.credit) - Number(row.amount)) < 0.01,
      );
      if (settlementLine) {
        const [ledger] = await qr.query(
          `SELECT id, name FROM chart_of_accounts WHERE id=? LIMIT 1`,
          [Number(settlementLine.account_id)],
        );
        await qr.query(
          `UPDATE sales_credit_note_refunds SET ledger_account_id=?, bank_name=? WHERE id=?`,
          [Number(settlementLine.account_id), ledger?.name ?? null, id],
        );
      }
      await qr.commitTransaction();
      return { success: true, message: 'Credit Note Voucher ledger lines saved.' };
    } catch (e) { await qr.rollbackTransaction(); throw e; } finally { await qr.release(); }
  }

  async approveDirectPaymentRequest(id: number, user: any): Promise<Record<string, any>> {
    const [row] = await this.ds.query(
      `SELECT r.id, r.credit_note_id, r.cn_journal_entry_id, r.payment_journal_entry_id,
              r.cash_transaction_id, r.status, r.payment_mode_category, j.is_posted
         FROM sales_credit_note_refunds r
         INNER JOIN journal_entries j ON j.id = r.payment_journal_entry_id
        WHERE r.id=?`,
      [id],
    );
    if (!row || !row.payment_journal_entry_id) throw new NotFoundException('Credit Note Voucher not found.');
    // Newly created Cash vouchers are already posted by Cashier and therefore
    // fail the status/is_posted guard. This still lets Accounts resolve legacy
    // deferred Cash drafts created before the immediate-posting workflow.
    if (String(row.status || '').toUpperCase() !== 'PENDING' || Number(row.is_posted) === 1) {
      throw new ConflictException('This Credit Note Voucher is no longer awaiting approval.');
    }
    const actorId = Number(user?.user_key ?? user?.id ?? 0) || 0;
    const actorName = user?.username || user?.email || user?.name || 'Accounts';
    const posted = await this.postingService.postJournal(Number(row.payment_journal_entry_id), actorId, actorName);
    if (row.cash_transaction_id) {
      // PostJournalResult does not include voucher_number. Read the value
      // from the persisted journal header after the posting operation.
      const [postedJournal] = await this.ds.query(
        `SELECT voucher_number
           FROM journal_entries
          WHERE id = ?
          LIMIT 1`,
        [Number(row.payment_journal_entry_id)],
      );
      await this.cashTxRepo.attachJournal(
        Number(row.cash_transaction_id),
        Number(row.payment_journal_entry_id),
        postedJournal?.voucher_number ?? null,
      );
    }
    await this.ds.query(
      `UPDATE sales_credit_note_refunds
          SET status='PAID', cn_journal_entry_id=COALESCE(cn_journal_entry_id, payment_journal_entry_id),
              paid_by=?, paid_by_name=?, paid_at=NOW()
        WHERE id=? AND payment_journal_entry_id=?`,
      [actorId || null, actorName, id, row.payment_journal_entry_id],
    );
    // If the Cashier voucher carried the invoice-derived credit-note reversal,
    // mark the Sales source as accounted for after Accounts posts the voucher.
    if (!row.cn_journal_entry_id && row.credit_note_id) {
      try {
        await this.salesDs.query(
          `UPDATE credit_note
              SET accounting_posted=1, accounting_posted_at=NOW(), journal_entry_id=?
            WHERE credit_note_id=?`,
          [row.payment_journal_entry_id, row.credit_note_id],
        );
      } catch {
        // Accounts journal is already posted; Sales-side status sync is best-effort.
      }
    }
    return { success: true, status: 'APPROVED', journal: posted, message: 'Credit Note Voucher approved and posted to GL.' };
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

  /**
   * Enrich Cashier credit-note rows with source invoice, posted invoice
   * voucher/GL lines, and receipts linked to the source invoice.
   */
  private async getSalesInvoiceContext(salesInvoiceId: number | null, invoiceNo: string | null) {
    if (!salesInvoiceId) return { invoice: null, invoiceVoucher: null, paymentVouchers: [] };
    const [invoice] = await this.salesDs.query(
      `SELECT sh.sales_inv_id AS salesInvoiceId, sh.sales_inv_no AS salesInvoiceNo,
              DATE_FORMAT(sh.invoice_date, '%Y-%m-%d') AS invoiceDate,
              DATE_FORMAT(sh.entry_date, '%Y-%m-%d') AS entryDate,
              sh.approval_status AS approvalStatus, sh.client_id AS clientId,
              sh.company_key AS companyKey, sh.final_total AS subtotalAmount,
              sh.discount_amount AS discountAmount, sh.tax_amount AS taxAmount,
              sh.final_amount AS invoiceAmount, sh.received_amount AS receivedAmount,
              sh.payment_status AS paymentStatus, sh.client_payment_mode AS clientPaymentMode,
              DATE_FORMAT(sh.payment_date, '%Y-%m-%d') AS paymentDate,
              DATE_FORMAT(sh.payment_completed_date, '%Y-%m-%d') AS paymentCompletedDate,
              sh.accounting_posted AS accountingPosted
         FROM sales_head sh WHERE sh.sales_inv_id = ? LIMIT 1`, [salesInvoiceId]);

    let journal: any = null;
    for (const refType of ['SALES_INVOICE', 'CASH_SALES_INVOICE']) {
      journal = await this.postingService.getExistingJournal(refType, salesInvoiceId);
      if (journal) break;
    }
    let invoiceVoucher: any = null;
    if (journal) {
      const [lines, glLines] = await Promise.all([
        this.postingService.getJournalLines(Number(journal.id)),
        this.ds.query(
          `SELECT gle.id, gle.account_id, coa.code AS account_code, coa.name AS account_name,
                  gle.debit, gle.credit, gle.reference_type, gle.reference_id,
                  gle.reference_number, gle.description, gle.posting_date
             FROM general_ledger_entries gle
             LEFT JOIN chart_of_accounts coa ON coa.id = gle.account_id
            WHERE gle.journal_entry_id = ? ORDER BY gle.id`, [Number(journal.id)]),
      ]);
      invoiceVoucher = {
        exists: true, journalId: Number(journal.id), voucherNumber: journal.voucher_number ?? null,
        voucherDate: journal.date ? dateOnly(journal.date) : null,
        narration: journal.narration ?? journal.description ?? null,
        isPosted: Boolean(journal.is_posted), postedAt: journal.posted_at ?? null,
        lines, generalLedgerEntries: glLines,
      };
    } else {
      invoiceVoucher = { exists: false, journalId: null, voucherNumber: null, isPosted: false, lines: [], generalLedgerEntries: [] };
    }

    const [cashTransactions, arReceipts] = await Promise.all([
      this.ds.query(
        `SELECT ct.id AS cashTransactionId, ct.source_type AS sourceType,
                ct.source_id AS sourceId, ct.source_ref AS sourceReference,
                ct.direction, ct.payment_date AS paymentDate, ct.amount,
                ct.currency_code AS currencyCode, ct.local_amount AS localAmount,
                ct.payment_mode_id AS paymentModeId, ct.ledger_account_id AS ledgerAccountId,
                coa.code AS ledgerCode, coa.name AS ledgerName,
                ct.reference_no AS referenceNo, ct.instrument_date AS instrumentDate,
                ct.receiver_name AS receiverName, ct.narration, ct.status,
                ct.journal_entry_id AS journalEntryId, ct.voucher_number AS voucherNumber,
                je.is_posted AS isPosted
           FROM cash_transactions ct
           LEFT JOIN chart_of_accounts coa ON coa.id = ct.ledger_account_id
           LEFT JOIN journal_entries je ON je.id = ct.journal_entry_id
          WHERE (ct.source_id = ? AND ct.source_type IN ('CASH_SALES_INVOICE','AR_RECEIPT','RECEIPT'))
             OR (? IS NOT NULL AND ct.source_ref = ?)
          ORDER BY ct.payment_date DESC, ct.id DESC`, [salesInvoiceId, invoiceNo, invoiceNo]),
      this.ds.query(
        `SELECT DISTINCT
                r.receipt_id AS receiptId, r.receipt_no AS voucherNumber,
                r.receipt_date AS paymentDate, r.receipt_amount AS amount,
                r.currency_code AS currencyCode, r.receipt_mode AS paymentMode,
                r.ledger_account_id AS ledgerAccountId, coa.code AS ledgerCode,
                coa.name AS ledgerName, r.bank_name AS bankName,
                r.bank_reference AS referenceNo, r.cheque_number AS chequeNo,
                r.cheque_date AS chequeDate, r.receipt_status AS status,
                r.gl_journal_entry_id AS journalEntryId, je.is_posted AS isPosted,
                pd.payment_mode AS instrumentMode, pd.transaction_id AS transactionId,
                pd.upi_id AS upiId, pd.clearance_status AS clearanceStatus,
                CASE WHEN s.source_invoice_id = ? THEN a.allocated_amount
                     ELSE r.receipt_amount END AS allocatedAmount
           FROM ar_receipts r
           LEFT JOIN ar_receipt_allocation a ON a.receipt_id = r.receipt_id
           LEFT JOIN ar_invoice_state s ON s.invoice_state_id = a.invoice_state_id
           LEFT JOIN ar_receipt_payment_details pd ON pd.receipt_id = r.receipt_id
           LEFT JOIN chart_of_accounts coa ON coa.id = r.ledger_account_id
           LEFT JOIN journal_entries je ON je.id = r.gl_journal_entry_id
          WHERE r.source_invoice_id = ?
             OR s.source_invoice_id = ?
             OR r.invoice_no = ?
          ORDER BY r.receipt_date DESC, r.receipt_id DESC`,
        [salesInvoiceId, salesInvoiceId, salesInvoiceId, invoiceNo]),
    ]);
    const paymentVouchers = [
      ...cashTransactions.map((x: any) => ({
        ...x, voucherKind: 'Cash Transaction', amount: Number(x.amount ?? 0),
        localAmount: Number(x.localAmount ?? 0), isPosted: Boolean(x.isPosted),
      })),
      ...arReceipts.map((x: any) => ({
        ...x, cashTransactionId: `AR-${x.receiptId}`, sourceType: 'AR_RECEIPT',
        direction: 'IN', receiverName: null, narration: null,
        amount: Number(x.allocatedAmount ?? x.amount ?? 0), localAmount: Number(x.amount ?? 0),
        referenceNo: x.referenceNo ?? x.transactionId ?? x.upiId ?? null,
        voucherKind: 'Customer Receipt', isPosted: Boolean(x.isPosted),
      })),
    ].sort((a: any, b: any) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
    return {
      invoice: invoice ? {
        ...invoice, subtotalAmount: Number(invoice.subtotalAmount ?? 0),
        discountAmount: Number(invoice.discountAmount ?? 0), taxAmount: Number(invoice.taxAmount ?? 0),
        invoiceAmount: Number(invoice.invoiceAmount ?? 0), receivedAmount: Number(invoice.receivedAmount ?? 0),
      } : null,
      invoiceVoucher,
      paymentVouchers,
    };
  }

  // ───────────────────────── list ─────────────────────────
  /**
   * Cashier's source of truth is Sales DB credit_note, not the refund table.
   * Refund rows are optional workflow metadata created by the accounting flow.
   * This ensures approved Direct Payment credit notes are visible even before
   * a sales_credit_note_refunds row exists.
   */
  async list(q: CreditNoteRefundListQueryDto) {
    const page = Math.max(1, Number(q.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(q.limit ?? 20)));

    const where: string[] = [
      `UPPER(TRIM(COALESCE(cn.approval_status, ''))) = 'APPROVED'`,
      `REPLACE(REPLACE(REPLACE(UPPER(TRIM(COALESCE(cn.payment_mode_category, ''))), ' ', ''), '_', ''), '-', '') = 'DIRECTPAYMENT'`,
      `COALESCE(cn.final_amount, 0) > 0`,
    ];
    const params: any[] = [];

    if (q.companyKey != null) {
      where.push('cn.company_key = ?');
      params.push(q.companyKey);
    }
    if (q.fromDate) {
      where.push('cn.credit_note_date >= ?');
      params.push(q.fromDate);
    }
    if (q.toDate) {
      where.push('cn.credit_note_date <= ?');
      params.push(q.toDate);
    }
    if (q.search?.trim()) {
      const s = `%${q.search.trim()}%`;
      where.push('(cn.credit_note_no LIKE ? OR sh.sales_inv_no LIKE ? OR cm.client_name LIKE ?)');
      params.push(s, s, s);
    }

    // Read every eligible credit note from Sales DB first.
    const sourceRows = await this.salesDs.query(
      `SELECT
          cn.credit_note_id,
          cn.credit_note_no,
          DATE_FORMAT(cn.credit_note_date, '%Y-%m-%d') AS credit_note_date,
          cn.sales_invoice_id,
          cn.client_id,
          cn.company_key,
          cn.final_amount,
          cn.payment_mode_category,
          cn.approval_status,
          cn.accounting_posted,
          cn.journal_entry_id,
          sh.sales_inv_no AS sales_invoice_no,
          cm.client_name
       FROM credit_note cn
       LEFT JOIN sales_head sh ON sh.sales_inv_id = cn.sales_invoice_id
       LEFT JOIN client_master cm ON cm.client_id = cn.client_id
       WHERE ${where.join(' AND ')}
       ORDER BY cn.credit_note_date DESC, cn.credit_note_id DESC`,
      params,
    );

    if (!sourceRows.length) {
      return {
        success: true,
        data: [],
        pagination: { page, limit, total: 0, pages: 0 },
        summary: {
          totalCount: 0, totalAmount: 0,
          paidCount: 0, paidAmount: 0,
          pendingCount: 0, pendingAmount: 0,
          notInitializedCount: 0, notInitializedAmount: 0,
        },
      };
    }

    // Accounts DB is queried separately: Sales and Accounts are distinct
    // TypeORM connections and must not be cross-joined.
    const ids = sourceRows.map((r: any) => Number(r.credit_note_id));
    const marks = ids.map(() => '?').join(',');
    const refundRows = await this.ds.query(
      `SELECT r.*, je.voucher_number AS cn_voucher_number
         FROM sales_credit_note_refunds r
         LEFT JOIN journal_entries je ON je.id = r.cn_journal_entry_id
        WHERE r.credit_note_id IN (${marks})
        ORDER BY r.id DESC`,
      ids,
    );

    // Keep the newest refund row if legacy data contains duplicates.
    const refundByCreditNote = new Map<number, any>();
    for (const refund of refundRows) {
      const key = Number(refund.credit_note_id);
      if (!refundByCreditNote.has(key)) refundByCreditNote.set(key, refund);
    }

    const allRows = await Promise.all(sourceRows.map(async (cn: any) => {
      const refund = refundByCreditNote.get(Number(cn.credit_note_id));
      const initialized = Boolean(refund);
      const status = refund?.status ?? 'PENDING';
      const invoiceContext = await this.getSalesInvoiceContext(
        cn.sales_invoice_id != null ? Number(cn.sales_invoice_id) : null,
        cn.sales_invoice_no ?? null,
      );
      const [creditNoteAccountingLines, paymentAccountingLines] = await Promise.all([
        cn.journal_entry_id != null
          ? this.ds.query(
              `SELECT jl.id, jl.account_id AS accountId, coa.code AS accountCode,
                      coa.name AS accountName, jl.debit, jl.credit,
                      jl.line_description AS narration
                 FROM journal_lines jl
                 LEFT JOIN chart_of_accounts coa ON coa.id = jl.account_id
                WHERE jl.journal_id = ? ORDER BY jl.id`, [Number(cn.journal_entry_id)])
          : Promise.resolve([]),
        refund?.payment_journal_entry_id != null
          ? this.ds.query(
              `SELECT jl.id, jl.account_id AS accountId, coa.code AS accountCode,
                      coa.name AS accountName, jl.debit, jl.credit,
                      jl.line_description AS narration
                 FROM journal_lines jl
                 LEFT JOIN chart_of_accounts coa ON coa.id = jl.account_id
                WHERE jl.journal_id = ? ORDER BY jl.id`, [Number(refund.payment_journal_entry_id)])
          : Promise.resolve([]),
      ]);
      const normalizeJournalLines = (items: any[]) => items.map((line: any) => ({
        ...line, debit: Number(line.debit || 0), credit: Number(line.credit || 0),
      }));
      return {
        // `id` is intentionally null until a refund workflow row exists.
        // Use creditNoteId for display/detail; do not call :id/payment-voucher
        // until the refund has been initialized by the accounting workflow.
        id: refund ? Number(refund.id) : null,
        refundId: refund ? Number(refund.id) : null,
        creditNoteId: Number(cn.credit_note_id),
        creditNoteNo: cn.credit_note_no ?? '',
        creditNoteDate: cn.credit_note_date ? dateOnly(cn.credit_note_date) : '',
        salesInvoiceId: cn.sales_invoice_id != null ? Number(cn.sales_invoice_id) : null,
        salesInvoiceNo: cn.sales_invoice_no ?? '',
        clientId: cn.client_id != null ? Number(cn.client_id) : null,
        clientName: cn.client_name ?? '',
        amount: Number(cn.final_amount ?? 0),
        paymentMode: refund?.payment_mode_code ?? '',
        modeCategory: cn.payment_mode_category ?? 'DIRECT_PAYMENT',
        bankName: refund?.bank_name ?? null,
        referenceNo: refund?.reference_no ?? null,
        chequeNo: refund?.cheque_no ?? null,
        chequeDate: refund?.cheque_date ? dateOnly(refund.cheque_date) : null,
        status,
        workflowInitialized: initialized,
        requiresRefundSetup: !initialized,
        cashierPayee: refund ? Number(refund.cashier_payee) === 1 : false,
        receiverName: refund?.receiver_name ?? null,
        paidByName: refund?.paid_by_name ?? null,
        paidAt: refund?.paid_at ?? null,
        cashTransactionId: refund?.cash_transaction_id != null ? Number(refund.cash_transaction_id) : null,
        voucherNumber: refund?.cn_voucher_number ?? null,
        paymentVoucherNumber: refund?.payment_voucher_number ?? null,
        paymentJournalEntryId: refund?.payment_journal_entry_id != null
          ? Number(refund.payment_journal_entry_id) : null,
        accountingPosted: Number(cn.accounting_posted) === 1,
        journalEntryId: cn.journal_entry_id != null ? Number(cn.journal_entry_id) : null,
        creditNoteAccountingLines: normalizeJournalLines(creditNoteAccountingLines),
        paymentAccountingLines: normalizeJournalLines(paymentAccountingLines),
        narration: refund?.narration ?? null,
        salesInvoiceDetails: invoiceContext.invoice,
        salesInvoiceVoucher: invoiceContext.invoiceVoucher,
        salesInvoicePaymentVouchers: invoiceContext.paymentVouchers,
        salesInvoicePaymentMode: invoiceContext.invoice?.clientPaymentMode ?? null,
        invoiceVoucherPosted: Boolean(invoiceContext.invoiceVoucher?.isPosted),
        canCreateVoucher: Boolean(invoiceContext.invoiceVoucher?.isPosted),
        invoicePostingMessage: invoiceContext.invoiceVoucher?.isPosted
          ? null
          : invoiceContext.invoiceVoucher?.exists
            ? 'The Sales Invoice voucher exists but has not been posted.'
            : 'The Sales Invoice has no accounting voucher. Post the invoice before creating a Credit Note Voucher.',
      };
    }));

    const summary = {
      totalCount: allRows.length,
      totalAmount: allRows.reduce((sum: number, r: any) => sum + r.amount, 0),
      paidCount: allRows.filter((r: any) => r.status === 'PAID').length,
      paidAmount: allRows.filter((r: any) => r.status === 'PAID')
        .reduce((sum: number, r: any) => sum + r.amount, 0),
      pendingCount: allRows.filter((r: any) => r.status === 'PENDING').length,
      pendingAmount: allRows.filter((r: any) => r.status === 'PENDING')
        .reduce((sum: number, r: any) => sum + r.amount, 0),
      notInitializedCount: allRows.filter((r: any) => !r.workflowInitialized).length,
      notInitializedAmount: allRows.filter((r: any) => !r.workflowInitialized)
        .reduce((sum: number, r: any) => sum + r.amount, 0),
    };

    const filteredRows = q.status
      ? allRows.filter((r: any) => String(r.status).toUpperCase() === String(q.status).toUpperCase())
      : allRows;
    const total = filteredRows.length;
    const data = filteredRows.slice((page - 1) * limit, page * limit);

    return {
      success: true,
      data,
      pagination: {
        page, limit, total,
        pages: Math.ceil(total / limit) || 0,
      },
      summary,
    };
  }
}