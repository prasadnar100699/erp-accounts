import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { StiInvoice } from '../../integration/entities/sti-invoice.entity';
import { SalesHead } from '../../integration/entities/sales-head.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { ClientContactDetails } from '../../integration/entities/client-contact-details.entity';
import { AccountingStatus, StiExpenseDetails } from '../../entities/sti_expense_details.entity';
import { VoucherService } from '../../voucher/services/voucher.service';
import { PostingService } from '../../voucher/services/posting.service';
import { CreateJournalVoucherDto } from '../../voucher/dto/create-journal-voucher.dto';
import { CreateStiGroupPaymentDto } from '../dto/sti-group-payment.dto';

type Actor = { id: number; name: string };
type JournalLine = { account_id: number; debit: number; credit: number; line_narration?: string };

@Injectable()
export class StiGroupWorkflowService {
  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectRepository(StiInvoice, 'sales')
    private readonly stiRepo: Repository<StiInvoice>,
    private readonly voucherService: VoucherService,
    private readonly postingService: PostingService,
  ) {}

  async availableForGrouping(q: { search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(q.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(q.limit ?? 100)));
    const qb = this.stiRepo.createQueryBuilder('sti')
      .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
      .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
      .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactId = sti.contactPersonId')
      .where('sh.approvalStatus = :approved', { approved: 'APPROVED' })
      .andWhere("(sti.invoiceStatus IS NULL OR sti.invoiceStatus <> 'CANCELLED')");
    if (q.search?.trim()) {
      const s = `%${q.search.trim()}%`;
      qb.andWhere('(sti.stiInvNo LIKE :s OR sh.salesInvNo LIKE :s OR cm.clientName LIKE :s)', { s });
    }

    const rows = await qb.clone().select([
      'sti.id AS expenseId', 'sti.stiInvNo AS expenseNo',
      'sh.salesInvNo AS salesInvoiceNo', 'sh.salesInvId AS salesInvoiceId',
      'sti.companyKey AS companyKey', 'sti.clientId AS clientId',
      'cm.clientName AS clientName', 'sti.contactPersonId AS contactPersonId',
      'ccd.contactName AS contactPersonName', 'sti.commissionAmt AS expenseAmount',
      'sti.invoiceType AS expenseType', 'sti.createdDate AS createdAt',
      'sh.invoiceDate AS invoiceDate', 'sti.r1 AS r1', 'sti.r2 AS r2',
    ]).orderBy('sti.createdDate', 'DESC').offset((page - 1) * limit).limit(limit).getRawMany();

    const groupedRows = await this.accountsDs.query(
      'SELECT expense_id FROM sti_payment_group_items'
    );
    const grouped = new Set(groupedRows.map((r: any) => Number(r.expense_id)));
    const confirmedRows = await this.accountsDs.query(
      'SELECT expense_id FROM sti_expense_details'
    );
    const confirmed = new Set(confirmedRows.map((r: any) => Number(r.expense_id)));

    const data = rows.filter((r: any) =>
      !grouped.has(Number(r.expenseId)) && !confirmed.has(Number(r.expenseId))
    ).map((r: any) => ({
      ...r,
      expenseId: Number(r.expenseId),
      clientId: r.clientId == null ? null : Number(r.clientId),
      expenseAmount: Number(r.expenseAmount ?? 0),
    }));
    return { success: true, data, pagination: { page, limit, total: data.length } };
  }

  async createGroup(dto: {
    clientId: number; clientName?: string;
    items: Array<{ expenseId: number; amount: number }>;
  }) {
    const ids = [...new Set((dto.items ?? []).map(x => Number(x.expenseId)))];
    if (ids.length < 2 || ids.length !== dto.items.length) {
      throw new BadRequestException('Select at least two different STI invoices.');
    }
    const source = await this.stiRepo.createQueryBuilder('sti')
      .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
      .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
      .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactId = sti.contactPersonId')
      .where('sti.id IN (:...ids)', { ids })
      .andWhere('sh.approvalStatus = :approved', { approved: 'APPROVED' })
      .select([
        'sti.id AS expenseId', 'sti.stiInvNo AS expenseNo',
        'sh.salesInvId AS salesInvoiceId', 'sh.salesInvNo AS salesInvoiceNo',
        'sti.companyKey AS companyKey', 'sti.clientId AS clientId',
        'cm.clientName AS clientName', 'sti.contactPersonId AS contactPersonId',
        'ccd.contactName AS contactPersonName', 'sti.commissionAmt AS expenseAmount',
        'sti.invoiceType AS expenseType', 'sti.r1 AS r1', 'sti.r2 AS r2',
      ]).getRawMany();

    if (source.length !== ids.length) throw new NotFoundException('One or more approved STI invoices were not found.');
    const first = source[0];
    if (Number(first.clientId) !== Number(dto.clientId)) {
      throw new BadRequestException('Selected invoices do not belong to the requested client.');
    }
    if (source.some((x: any) => Number(x.clientId) !== Number(first.clientId) ||
      String(x.companyKey ?? '') !== String(first.companyKey ?? ''))) {
      throw new BadRequestException('All invoices must belong to the same client and company.');
    }

    const amounts = new Map(
      dto.items.map(x => [Number(x.expenseId), this.money(Number(x.amount))]),
    );
    for (const row of source) {
      const amount = amounts.get(Number(row.expenseId));
      if (amount == null || !Number.isFinite(amount) || amount <= 0) {
        throw new BadRequestException(`Invalid group amount for ${row.expenseNo}.`);
      }
    }

    return this.accountsDs.transaction(async manager => {
      const placeholders = ids.map(() => '?').join(',');
      const existing = await manager.query(
        `SELECT expense_id FROM sti_payment_group_items WHERE expense_id IN (${placeholders}) FOR UPDATE`, ids,
      );
      if (existing.length) throw new ConflictException('One or more invoices already belong to a payment group.');
      const detailsExisting = await manager.query(
        `SELECT expense_id FROM sti_expense_details WHERE expense_id IN (${placeholders}) FOR UPDATE`, ids,
      );
      if (detailsExisting.length) throw new ConflictException('One or more invoices already have an STI expense snapshot.');

      const total = this.money(
        source.reduce(
          (sum: number, row: any) =>
            sum + amounts.get(Number(row.expenseId))!,
          0,
        ),
      );
      const groupNo = `STI-GRP-${Date.now()}`;
      const inserted = await manager.query(
        `INSERT INTO sti_payment_groups
         (group_no, company_key, client_id, client_name, cash_transaction_id, payment_date,
          expense_count, total_amount, posted_amount, remaining_amount, currency_code,
          receiver_name, narration, paid_by, paid_by_name, status, accounting_status)
         VALUES (?, ?, ?, ?, NULL, CURDATE(), ?, ?, 0, ?, 'BIF', NULL, 'STI JV allocation group', NULL, NULL, 'ACTIVE', 'PENDING')`,
        [groupNo, first.companyKey ?? null, first.clientId, first.clientName ?? dto.clientName ?? '',
          source.length, total, total],
      );
      const groupId = Number(inserted.insertId);

      for (const row of source) {
        const amount = amounts.get(Number(row.expenseId))!;
        const detail = Object.assign(new StiExpenseDetails(), {
          expenseId: Number(row.expenseId), expenseNo: row.expenseNo ?? '',
          salesInvoiceId: row.salesInvoiceId, salesInvoiceNo: row.salesInvoiceNo ?? '',
          companyKey: row.companyKey ?? null, clientId: row.clientId,
          clientName: row.clientName ?? '', contactPersonId: row.contactPersonId,
          contactPersonName: row.contactPersonName ?? '',
          expenseAmount: Number(row.expenseAmount ?? 0), expenseType: row.expenseType ?? '',
          expenseStatus: 'UNPAID', paymentStatus: 'PENDING', paymentDate: null,
          paidBy: null, paidByName: null, sourceSystem: 'SALES',
          sourceExpenseId: Number(row.expenseId), r1: row.r1 ?? null, r2: row.r2 ?? null,
          accountingStatus: 'PENDING', postedAmount: 0, remainingAmount: Number(row.expenseAmount ?? 0),
        });
        const [saved] = await manager.getRepository(StiExpenseDetails).save([detail]);
        await manager.query(
          `INSERT INTO sti_payment_group_items
           (group_id, expense_id, sti_expense_details_id, expense_no, sales_invoice_no,
            contact_person_name, expense_type, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [groupId, row.expenseId, saved.id, row.expenseNo ?? '', row.salesInvoiceNo ?? null,
            row.contactPersonName ?? null, row.expenseType ?? null, amount],
        );
      }
      return { success: true, data: { groupId, groupNo, clientId: Number(first.clientId), clientName: first.clientName, count: source.length, totalAmount: total } };
    });
  }

  async updateGroupItem(groupId: number, itemId: number, amount: number) {
    const value = this.money(Number(amount));
    if (!Number.isFinite(value) || value <= 0) throw new BadRequestException('Amount must be greater than zero.');
    return this.accountsDs.transaction(async manager => {
      const [group] = await manager.query(
        'SELECT id, status FROM sti_payment_groups WHERE id = ? FOR UPDATE',
        [groupId],
      );
      if (!group) throw new NotFoundException('STI group not found.');
      if (group.status !== 'ACTIVE') throw new ConflictException('STI group is not active.');

      const [item] = await manager.query(
        `SELECT * FROM sti_payment_group_items WHERE id = ? AND group_id = ? FOR UPDATE`, [itemId, groupId],
      );
      if (!item) throw new NotFoundException('Group item not found.');
      const [totals] = await manager.query(
        `SELECT
           (SELECT COALESCE(SUM(amount), 0)
              FROM sti_payment_group_items WHERE group_id = ?) AS group_total,
           (SELECT COALESCE(SUM(booked_amount), 0)
              FROM sti_payment_group_jv_audit
             WHERE group_id = ? AND entry_status = 'POSTED') AS posted_total`,
        [groupId, groupId],
      );
      const groupTotal = Number(totals?.group_total ?? 0);
      const postedTotal = Number(totals?.posted_total ?? 0);
      const updatedGroupTotal = this.money(groupTotal - Number(item.amount) + value);
      if (updatedGroupTotal + 0.005 < postedTotal) {
        throw new BadRequestException(
          `Group total cannot be lower than the amount already posted (${postedTotal}).`,
        );
      }
      const remaining = Math.max(this.money(updatedGroupTotal - postedTotal), 0);
      const accountingStatus =
        remaining <= 0.01
          ? AccountingStatus.POSTED
          : postedTotal > 0.01
            ? AccountingStatus.PARTIAL
            : AccountingStatus.PENDING;

      await manager.query('UPDATE sti_payment_group_items SET amount = ? WHERE id = ?', [value, itemId]);
      await manager.query(
        `UPDATE sti_payment_groups
            SET total_amount = ?, posted_amount = ?, remaining_amount = ?,
                accounting_status = ?
          WHERE id = ?`,
        [
          updatedGroupTotal,
          postedTotal,
          remaining,
          accountingStatus,
          groupId,
        ],
      );
      return { success: true, data: { itemId, amount: value } };
    });
  }

  async postGroupJournal(groupId: number, dto: {
    voucher_date: string; fiscal_period_id: number; narration: string;
    lines: JournalLine[];
  }, actor: Actor) {
    this.validateJournal(dto.lines);
    const debit = this.money(dto.lines.reduce((s, x) => s + Number(x.debit || 0), 0));
    const credit = this.money(dto.lines.reduce((s, x) => s + Number(x.credit || 0), 0));
    if (Math.abs(debit - credit) > 0.01) throw new BadRequestException('Total debit must equal total credit.');
    if (debit <= 0) throw new BadRequestException('JV amount must be greater than zero.');

    return this.accountsDs.transaction(async manager => {
      const [group] = await manager.query('SELECT * FROM sti_payment_groups WHERE id = ? FOR UPDATE', [groupId]);
      if (!group) throw new NotFoundException('STI group not found.');
      if (group.status !== 'ACTIVE') throw new ConflictException('STI group is not active.');

      const [totals] = await manager.query(
        `SELECT
           COALESCE(SUM(i.amount), 0) AS group_total,
           COALESCE((
             SELECT SUM(a.booked_amount)
               FROM sti_payment_group_jv_audit a
              WHERE a.group_id = ?
                AND a.entry_status = 'POSTED'
           ), 0) AS posted_total
         FROM sti_payment_group_items i
         WHERE i.group_id = ?`,
        [groupId, groupId],
      );
      const groupTotal = this.money(Number(totals?.group_total ?? 0));
      const postedBefore = this.money(Number(totals?.posted_total ?? 0));
      const remainingBefore = this.money(groupTotal - postedBefore);
      if (remainingBefore <= 0.01) {
        throw new ConflictException('This merged STI group is already fully accounted for.');
      }
      if (debit - remainingBefore > 0.005) {
        throw new BadRequestException(
          `JV amount (${debit}) exceeds the remaining group amount (${remainingBefore}).`,
        );
      }

      const transaction = manager.queryRunner;
      if (!transaction?.isTransactionActive) {
        throw new Error('STI group journal posting requires an active transaction.');
      }

      const journal = await this.voucherService.createManualJournal({
        date: dto.voucher_date, fiscal_period_id: dto.fiscal_period_id,
        narration: dto.narration, reference: group.group_no,
        voucher_type: 'CASH_PAYMENT', lines: dto.lines,
      } as CreateJournalVoucherDto, transaction);
      await this.postingService.postJournalWithManager(
        journal.id,
        manager,
        actor.id,
        actor.name,
      );

      const postedAfter = this.money(postedBefore + debit);
      const remainingAfter = Math.max(this.money(groupTotal - postedAfter), 0);
      const accountingStatus = remainingAfter <= 0.01 ? 'POSTED' : 'PARTIAL';
      await manager.query(
        `UPDATE sti_payment_groups
            SET total_amount = ?, posted_amount = ?, remaining_amount = ?,
                accounting_status = ?, journal_entry_id = ?, voucher_number = ?,
                posted_by = ?, posted_by_name = ?, posted_at = NOW(),
                accounting_narration = ?
          WHERE id = ?`,
        [groupTotal, postedAfter, remainingAfter, accountingStatus, journal.id, journal.voucher_number,
          actor.id, actor.name, dto.narration, groupId],
      );
      await manager.query(
        `INSERT INTO sti_payment_group_jv_audit
          (group_id, journal_entry_id, voucher_number, voucher_date,
           fiscal_period_id, booked_amount, narration, entry_status,
           posted_by, posted_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?)`,
        [
          groupId,
          journal.id,
          journal.voucher_number,
          dto.voucher_date,
          dto.fiscal_period_id,
          debit,
          dto.narration,
          actor.id,
          actor.name,
        ],
      );
      return {
        success: true,
        message: 'Journal voucher posted against merged STI group.',
        data: {
          groupId,
          journalId: journal.id,
          voucherNumber: journal.voucher_number,
          jvAmount: debit,
          groupTotal,
          postedAmount: postedAfter,
          remainingAmount: remainingAfter,
          accountingStatus,
          cashierEligible: postedBefore <= 0.01,
        },
      };
    });
  }

  async createGroupPayment(
    groupId: number,
    dto: CreateStiGroupPaymentDto,
    actor: Actor,
  ) {
    this.validateJournal(dto.lines);
    const debit = this.money(
      dto.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0),
    );
    const credit = this.money(
      dto.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0),
    );
    if (Math.abs(debit - credit) > 0.01) {
      throw new BadRequestException('Total debit must equal total credit.');
    }

    return this.accountsDs.transaction(async (manager) => {
      const [group] = await manager.query(
        'SELECT * FROM sti_payment_groups WHERE id = ? FOR UPDATE',
        [groupId],
      );
      if (!group) throw new NotFoundException('STI group not found.');
      if (group.status !== 'ACTIVE') {
        throw new ConflictException('STI group is not active.');
      }

      if (group.cash_transaction_id != null) {
        const [existingPayment] = await manager.query(
          'SELECT voucher_number FROM cash_transactions WHERE id = ? LIMIT 1',
          [group.cash_transaction_id],
        );
        return {
          success: true,
          already_exists: true,
          voucher_number: existingPayment?.voucher_number ?? null,
        };
      }

      const [totals] = await manager.query(
        `SELECT
           COALESCE(SUM(i.amount), 0) AS group_total,
           COALESCE((
             SELECT SUM(a.booked_amount)
               FROM sti_payment_group_jv_audit a
              WHERE a.group_id = ?
                AND a.entry_status = 'POSTED'
           ), 0) AS posted_total
         FROM sti_payment_group_items i
         WHERE i.group_id = ?`,
        [groupId, groupId],
      );
      const groupTotal = this.money(Number(totals?.group_total ?? 0));
      const postedTotal = this.money(Number(totals?.posted_total ?? 0));
      if (groupTotal <= 0 || Math.abs(groupTotal - postedTotal) > 0.01) {
        throw new ConflictException(
          'Post the full group amount through JVs before creating its payment voucher.',
        );
      }
      if (Math.abs(debit - groupTotal) > 0.01) {
        throw new BadRequestException(
          `Payment voucher amount must equal the group total (${groupTotal}).`,
        );
      }

      const creditLines = dto.lines.filter((line) => Number(line.credit || 0) > 0);
      if (
        creditLines.length !== 1 ||
        Number(creditLines[0].account_id) !== dto.ledger_account_id ||
        Math.abs(Number(creditLines[0].credit) - groupTotal) > 0.01
      ) {
        throw new BadRequestException(
          'Use the selected payment ledger for one credit line equal to the full group total.',
        );
      }
      const [ledger] = await manager.query(
        `SELECT id FROM chart_of_accounts
          WHERE id = ? AND is_active = 1 AND allow_posting = 1 AND is_group = 0
          LIMIT 1`,
        [dto.ledger_account_id],
      );
      if (!ledger) {
        throw new BadRequestException('Select an active posting ledger for this payment.');
      }

      const expectedCategory =
        dto.payment_mode === 'CASH'
          ? 'CASH'
          : dto.payment_mode === 'CHEQUE'
            ? 'CHEQUE'
            : 'BANK';
      const expectedModeName =
        dto.payment_mode === 'BANK_TRANSFER'
          ? 'Bank Transfer'
          : dto.payment_mode === 'CHEQUE'
            ? 'Cheque'
            : 'Cash';
      const [mode] = await manager.query(
        `SELECT id, code, category, auto_post
           FROM payment_mode
          WHERE is_active = 1
            AND (UPPER(code) = ? OR LOWER(TRIM(name)) = LOWER(?))
          ORDER BY CASE WHEN UPPER(code) = ? THEN 0 ELSE 1 END
          LIMIT 1`,
        [dto.payment_mode, expectedModeName, dto.payment_mode],
      );
      if (!mode) {
        throw new BadRequestException(
          `Payment mode "${dto.payment_mode}" is not active or configured.`,
        );
      }
      const matchedConfiguredCode =
        String(mode.code ?? '').toUpperCase() === dto.payment_mode;
      if (
        matchedConfiguredCode &&
        String(mode.category).toUpperCase() !== expectedCategory
      ) {
        throw new BadRequestException(
          `Payment mode "${dto.payment_mode}" has an invalid configured category.`,
        );
      }
      const paymentModeCategory = matchedConfiguredCode
        ? String(mode.category).toUpperCase()
        : expectedCategory;

      const [firstItem] = await manager.query(
        `SELECT expense_id, sti_expense_details_id
           FROM sti_payment_group_items
          WHERE group_id = ?
          ORDER BY id ASC
          LIMIT 1`,
        [groupId],
      );
      if (!firstItem || firstItem.sti_expense_details_id == null) {
        throw new ConflictException('STI group has no valid invoice snapshot to link the payment.');
      }

      const transaction = manager.queryRunner;
      if (!transaction?.isTransactionActive) {
        throw new Error('STI group payment requires an active transaction.');
      }

      const isCash = paymentModeCategory === 'CASH';
      const journal = await this.voucherService.createManualJournal({
        date: dto.date,
        fiscal_period_id: dto.fiscal_period_id,
        narration: dto.narration,
        reference: dto.reference_no || group.group_no,
        voucher_type: isCash ? 'CASH_PAYMENT' : 'BANK_PAYMENT',
        lines: dto.lines,
      } as CreateJournalVoucherDto, transaction);

      const autoPost = matchedConfiguredCode
        ? Number(mode.auto_post) === 1
        : paymentModeCategory !== 'CHEQUE';
      if (autoPost) {
        await this.postingService.postJournalWithManager(
          journal.id,
          manager,
          actor.id,
          actor.name,
        );
      }

      const paymentModeId = Number(mode.id);
      const cashTransactionResult = await manager.query(
        `INSERT INTO cash_transactions
          (source_type, direction, source_id, source_ref, company_key,
           payment_date, amount, currency_code, local_currency, exchange_rate,
           local_amount, narration, receiver_name, paid_by, status,
           journal_entry_id, voucher_number, ledger_account_id, payment_mode_id,
           reference_no, instrument_date, clearance_status, sti_expense_details_id)
         VALUES (?, 'OUT', ?, ?, ?, ?, ?, 'BIF', 'BIF', 1, ?, ?, ?, ?, ?,
                 ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'SI_EXPENSE',
          Number(firstItem.expense_id),
          group.group_no,
          group.company_key ?? null,
          dto.date,
          groupTotal,
          groupTotal,
          dto.narration,
          group.client_name ?? null,
          actor.id,
          autoPost ? 'POSTED' : 'PENDING_APPROVAL',
          journal.id,
          journal.voucher_number,
          dto.ledger_account_id,
          paymentModeId,
          dto.reference_no ?? null,
          paymentModeCategory === 'CHEQUE' ? dto.date : null,
          paymentModeCategory === 'CHEQUE' ? 'PENDING' : 'NOT_REQUIRED',
          Number(firstItem.sti_expense_details_id),
        ],
      );
      const cashTransactionId = Number(cashTransactionResult.insertId);

      await manager.query(
        `UPDATE sti_payment_groups
            SET cash_transaction_id = ?, payment_date = ?, receiver_name = ?,
                narration = ?, paid_by = ?, paid_by_name = ?
          WHERE id = ?`,
        [
          cashTransactionId,
          dto.date,
          group.client_name ?? null,
          dto.narration,
          actor.id,
          actor.name,
          groupId,
        ],
      );

      return {
        success: true,
        already_exists: false,
        message: autoPost
          ? 'STI group payment voucher posted successfully.'
          : 'STI group payment voucher created and is pending approval.',
        voucher_number: journal.voucher_number,
        cash_transaction_id: cashTransactionId,
        payment_status: autoPost ? 'POSTED' : 'PENDING_APPROVAL',
      };
    });
  }

  private validateJournal(lines: JournalLine[]) {
    if (!Array.isArray(lines) || lines.length < 2) throw new BadRequestException('Minimum 2 journal lines are required.');
    let debit = 0, credit = 0;
    for (const line of lines) {
      const d = Number(line.debit || 0), c = Number(line.credit || 0);
      if (d < 0 || c < 0 || (d > 0 && c > 0) || d + c <= 0) throw new BadRequestException('Each journal line must contain either a positive debit or credit.');
      debit += d; credit += c;
    }
    if (Math.abs(debit - credit) > 0.01) throw new BadRequestException('Total debit must equal total credit.');
  }
  private money(v: number) { return Math.round((v + Number.EPSILON) * 100) / 100; }
}
