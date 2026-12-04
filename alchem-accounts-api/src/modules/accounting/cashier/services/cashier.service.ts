// src/modules/accounting/cashier/services/cashier.service.ts
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { CashierRepository } from '../../cashier/repositories/cashier.repository';
import { CashierQueryDto } from '../dto/cashier-query.dto';
import { ConfirmPaymentDto } from '../../cashier/dto/confirm-payment.dto';
import {
  PaginationMetaDto,
  SiExpenseListResponseDto,
  SiExpenseResponseDto,
} from '../../cashier/dto/si-expense-response.dto';
import { ConfirmPaymentResponseDto } from '../../cashier/dto/confirm-payment-response.dto';
import { CreateStiExpenseDetailsPayload } from '../../cashier/interfaces/si-expense.interface';
import { CashierSummaryResponseDto } from '../../cashier/dto/cashier-summary-response.dto';
import { SiExpenseDetailResponseDto, SiExpenseDetailDataDto, } from '../../cashier/dto/si-expense-detail-response.dto';
import { VoucherPrintResponseDto } from '../../cashier/dto/voucher-print-response.dto';
import { CashTransactionRepository } from '../../cashier/repositories/cash-transaction.repository';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { fetchUserNames } from '../../../../common/utils/user-key.util';
import { MergeConfirmPaymentDto } from '../dto/merge-confirm-payment.dto';
import { StiCashEligibleInvoicesQueryDto } from '../dto/sti-cash-query.dto';
import { CompanyService } from '../../company/company.service';

export interface CurrentUser {
  id: number;
  name: string;
}

@Injectable()
export class CashierService {
  private readonly logger = new Logger(CashierService.name);

  constructor(
    private readonly cashierRepository: CashierRepository,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly companyService: CompanyService,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  async resolveActor(user: any): Promise<CurrentUser> {
    const explicitKey = [user?.user_key, user?.id, user?.userId, user?.userKey, user?.sub]
      .map(Number)
      .find((n) => Number.isSafeInteger(n) && n > 0);

    const ident = user?.username ?? user?.email;
    const cols = `user_key, first_name, middle_name, last_name, username`;

    let rows: any[] = [];
    if (explicitKey) {
      rows = await this.usersDs.query(
        `SELECT ${cols} FROM users WHERE user_key = ? LIMIT 1`,
        [explicitKey],
      );
    } else if (typeof ident === 'string' && ident.trim()) {
      rows = await this.usersDs.query(
        `SELECT ${cols} FROM users WHERE username = ? OR email_id = ? LIMIT 1`,
        [ident.trim(), ident.trim()],
      );
    }

    const row = rows?.[0];
    const userKey = Number(row?.user_key ?? explicitKey);
    if (!Number.isSafeInteger(userKey) || userKey <= 0) {
      throw new ForbiddenException('Authenticated user required to confirm payment.');
    }

    const fullName = [row?.first_name, row?.middle_name, row?.last_name]
      .filter(Boolean).join(' ').trim();

    return { id: userKey, name: fullName || row?.username || `User #${userKey}` };
  }

  async getSiExpenses(query: CashierQueryDto): Promise<SiExpenseListResponseDto> {
    try {
      const { rows, total } = await this.cashierRepository.findSiExpenses(query);

      const data = rows.map((row) => SiExpenseResponseDto.fromRaw(row));
      const pagination = new PaginationMetaDto(query.page ?? 1, query.limit ?? 20, total);

      return new SiExpenseListResponseDto(data, pagination, 'SI Expenses fetched successfully');
    } catch (error) {
      this.logger.error(
        `getSiExpenses failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException(
        'Failed to fetch SI expenses',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Phase 1 Confirm Payment.
   *
   * Reads the expense from the SALES database, validates it, and saves a
   * payment snapshot into sti_expense_details (Accounts DB) only. Does NOT
   * touch Journal Entries/Lines, GL Entries, payment_waiting_list, AP, AR,
   * or the Sales DB.
   */
  async confirmPayment(expenseId: number, dto: ConfirmPaymentDto, user: any) {
    try {
      const currentUser = await this.resolveActor(user);
      const expense = await this.cashierRepository.findExpenseById(expenseId);

      if (!expense) {
        throw new NotFoundException('Expense not found.');
      }

      if (expense.approvalStatus !== 'APPROVED') {
        throw new BadRequestException('Expense is not approved.');
      }

      if (expense.invoiceStatus === 'PAID') {
        throw new BadRequestException('Expense already paid.');
      }

      const alreadyConfirmed = await this.cashierRepository.exists(expenseId);
      if (alreadyConfirmed) {
        throw new ConflictException('Expense already confirmed.');
      }

      const narration = dto.narration?.trim() || dto.remarks?.trim() || '';
      const payload: CreateStiExpenseDetailsPayload = {
        expenseId: expense.id,
        expenseNo: expense.expenseNo ?? '',
        salesInvoiceId: expense.salesInvoiceId,
        salesInvoiceNo: expense.salesInvoiceNo ?? '',
        companyKey: expense.companyKey ?? '',
        clientId: expense.clientId,
        clientName: expense.clientName ?? '',
        contactPersonId: expense.contactPersonId,
        contactPersonName: expense.contactPersonName ?? '',
        expenseAmount: expense.expenseAmount != null ? Number(expense.expenseAmount) : 0,
        expenseType: expense.expenseType ?? '',
        expenseStatus: expense.invoiceStatus ?? '',
        paymentDate: dto.paymentDate,
        remarks: narration || null,
        receiptNo: null,
        paidBy: currentUser.id,
        paidByName: currentUser.name,
        paymentStatus: 'PAID',
        sourceSystem: 'SALES',
        sourceExpenseId: expense.id,
        r1: expense.r1 ?? null,
        r2: expense.r2 ?? null,
      };

      const amount = Number(expense.expenseAmount ?? 0);
      let cashTransactionId = 0;
      const saved = await this.cashierRepository.createPayment(
        payload,
        async (manager, row) => {
          cashTransactionId = await this.cashTxRepo.insert(
            {
              source_type: 'SI_EXPENSE',
              direction: 'OUT',
              source_id: expense.id,
              source_ref: expense.salesInvoiceNo || expense.expenseNo,
              company_key: expense.companyKey != null ? Number(expense.companyKey) : null,
              payment_date: dto.paymentDate,
              amount,
              currency_code: 'BIF',
              local_currency: 'BIF',
              exchange_rate: 1,
              local_amount: amount,
              narration: narration || `Cash paid - SI ${expense.salesInvoiceNo || expense.id}`,
              receiver_name: dto.receiverName.trim(),
              paid_by: currentUser.id,
              sti_expense_details_id: row.id,
            },
            manager,
          );
        },
      );

      await this.cashierRepository.markSalesStiInvoicesPaid([expense.id], {
        paidBy: currentUser.id,
        paymentDate: dto.paymentDate,
      });

      return new ConfirmPaymentResponseDto(
        {
          expenseId: saved.expenseId,
          expenseNo: saved.expenseNo,
          paymentStatus: saved.paymentStatus,
          cashTransactionId,
        },
        'Payment confirmed successfully.',
      );
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error(
        `confirmPayment failed for expense ${expenseId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Internal server error', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getSummary(): Promise<CashierSummaryResponseDto> {
    try {
      const [pendingExpenses, todaysPayments] = await Promise.all([
        this.cashierRepository.countPendingExpenses(),
        this.cashierRepository.getTodaysPaymentsSummary(),
      ]);

      return new CashierSummaryResponseDto(
        {
          pendingExpenses,
          todaysPayments: todaysPayments.count,
          todaysPaymentAmount: todaysPayments.amount,
        },
        'Cashier summary fetched successfully',
      );
    } catch (error) {
      this.logger.error(
        `getSummary failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to fetch cashier summary', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getPaidSiExpenses(query: CashierQueryDto): Promise<SiExpenseListResponseDto> {
    try {
      const { rows, total } = await this.cashierRepository.findPaidSiExpenses(query);
      const data = rows.map((row) => SiExpenseResponseDto.fromRaw(row));
      const pagination = new PaginationMetaDto(query.page ?? 1, query.limit ?? 20, total);

      return new SiExpenseListResponseDto(
        data,
        pagination,
        'Paid SI Expenses fetched successfully',
      );
    } catch (error) {
      this.logger.error(
        `getPaidSiExpenses failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException(
        'Failed to fetch paid SI expenses',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getExpenseDetail(expenseId: number): Promise<SiExpenseDetailResponseDto> {
    try {
      const header = await this.cashierRepository.findExpenseDetailById(expenseId);
      if (!header) {
        throw new NotFoundException('Expense not found.');
      }

      const auditRows = await this.cashierRepository.findAuditEntriesByExpenseId(expenseId);

      const toDate = (v: Date | string | null): string => {
        if (!v) return '';
        const d = v instanceof Date ? v : new Date(v);
        return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
      };
      const toDateTime = (v: Date | string | null): string => {
        if (!v) return '';
        const d = v instanceof Date ? v : new Date(v);
        return Number.isNaN(d.getTime()) ? '' : d.toISOString();
      };
      const num = (v: string | number | null | undefined) =>
        v != null ? Number(v) : 0;

      const data: SiExpenseDetailDataDto = {
        id: Number(header.id),
        expenseId: Number(header.expenseId),
        expenseNo: header.expenseNo ?? '',
        salesInvoiceId: header.salesInvoiceId != null ? Number(header.salesInvoiceId) : null,
        salesInvoiceNo: header.salesInvoiceNo ?? '',
        clientId: header.clientId != null ? Number(header.clientId) : null,
        clientName: header.clientName ?? '',
        contactPersonId: header.contactPersonId != null ? Number(header.contactPersonId) : null,
        contactPersonName: header.contactPersonName ?? '',
        expenseAmount: num(header.expenseAmount),
        postedAmount: num(header.postedAmount),
        remainingAmount: num(header.remainingAmount),
        expenseType: header.expenseType ?? '',
        expenseStatus: header.expenseStatus ?? '',
        paymentDate: toDate(header.paymentDate),
        remarks: header.remarks ?? null,
        r1: header.r1 ?? null,
        r2: header.r2 ?? null,
        journalEntryId: header.journalEntryId != null ? Number(header.journalEntryId) : null,
        voucherNumber: header.voucherNumber ?? null,
        accountingStatus: header.accountingStatus ?? 'PENDING',
        postedBy: header.postedBy != null ? Number(header.postedBy) : null,
        postedByName: header.postedByName ?? null,
        postedAt: toDateTime(header.postedAt),
        accountingNarration: header.accountingNarration ?? null,
        receiptNo: header.receiptNo ?? null,
        paidBy: header.paidBy != null ? Number(header.paidBy) : null,
        paidByName: header.paidByName ?? 'Unknown',
        paymentStatus: header.paymentStatus ?? 'PAID',
        sourceSystem: header.sourceSystem ?? 'SALES',
        createdAt: toDateTime(header.createdAt),
        updatedAt: toDateTime(header.updatedAt),

        auditEntries: auditRows.map((a) => ({
          id: Number(a.id),
          journalEntryId: Number(a.journalEntryId),
          voucherNumber: a.voucherNumber,
          voucherDate: toDate(a.voucherDate),
          fiscalPeriodId: Number(a.fiscalPeriodId),
          bookedAmount: num(a.bookedAmount),
          remainingAmount: num(a.remainingAmount),
          totalDebit: num(a.totalDebit),
          totalCredit: num(a.totalCredit),
          narration: a.narration ?? null,
          entryStatus: a.entryStatus ?? 'POSTED',
          accountingStatus: a.accountingStatus ?? 'PENDING',
          postedBy: a.postedBy != null ? Number(a.postedBy) : null,
          postedByName: a.postedByName ?? null,
          receivedByName: a.receivedByName ?? null,   // ← new
          ledgerName: a.ledgerName ?? null,           // ← new
          remarks: a.remarks ?? null,
          createdAt: toDateTime(a.createdAt),
        })),
      };

      return new SiExpenseDetailResponseDto(data);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `getExpenseDetail failed for ${expenseId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to fetch expense details', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getVoucherPrintData(
    expenseId: number,
    auditId: number,
  ): Promise<VoucherPrintResponseDto> {
    try {
      const raw = await this.cashierRepository.findVoucherPrintData(expenseId, auditId);
      if (!raw) {
        throw new NotFoundException('Voucher not found for this expense.');
      }

      const toDate = (v: Date | string | null): string => {
        if (!v) return '';
        const d = v instanceof Date ? v : new Date(v);
        return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
      };

      return new VoucherPrintResponseDto({
        auditId: Number(raw.auditId),
        expenseId: Number(raw.expenseId),
        journalEntryId: Number(raw.journalEntryId),
        voucherNo: raw.voucherNumber ?? '',
        voucherDate: toDate(raw.voucherDate),
        amount: Number(raw.bookedAmount ?? 0),
        ledgerName: raw.ledgerName ?? '—',
        receivedByName: raw.receivedByName ?? '',
        narration: raw.narration ?? '',
        preparedByName: raw.postedByName ?? '',
        currency: 'BIF',
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `getVoucherPrintData failed expense=${expenseId} audit=${auditId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to fetch voucher print data', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  // Inject CashTransactionRepository in constructor

  async getCashPaymentHistory(query: {
    search?: string;
    fromDate?: string;
    toDate?: string;
    sourceType?: string;
    paidBy?: number;
    direction?: 'IN' | 'OUT';
    page?: number;
    limit?: number;
  }) {
    const { rows, total } = await this.cashTxRepo.findHistory({
      search: query.search,
      fromDate: query.fromDate,
      toDate: query.toDate,
      sourceType: query.sourceType,
      paidBy: query.paidBy,
      direction: query.direction,
      page: query.page ?? 1,
      limit: query.limit ?? 50,
    });

    const names = await fetchUserNames(this.usersDs, rows.map((row) => row.paid_by));
    const parties = await this.cashTxRepo.resolveParties(rows);

    const data = rows.map((r) => ({
      id: Number(r.id),
      receiptNo: r.voucher_number || `CT-${r.id}`,
      expenseNo: r.source_ref || String(r.source_id),
      salesInvoice: r.source_type === 'SI_EXPENSE' ? (r.source_ref ?? '') : '',
      client: parties.get(`${r.source_type}-${r.source_id}`) ?? '',
      contactPerson: '',
      amount: Number(r.local_amount ?? r.amount ?? 0),
      expenseType: r.source_type,
      paidDate: r.payment_date,          // now a full timestamp
      paidBy: r.paid_by != null ? Number(r.paid_by) : null,
      cashier:
        r.paid_by != null
          ? names.get(Number(r.paid_by)) ?? `User #${r.paid_by}`
          : '',
      receiverName: r.receiver_name ?? '',
      remarks: r.narration ?? null,
      sourceType: r.source_type,
      direction: r.direction,
      sourceId: Number(r.source_id),
      currencyCode: r.local_currency ?? r.currency_code,
      status: r.status,
    }));

    return {
      success: true,
      message: 'Cash payment history fetched',
      data,
      pagination: {
        page: query.page ?? 1,
        limit: query.limit ?? 50,
        total,
        pages: Math.ceil(total / (query.limit ?? 50)) || 0,
      },
    };
  }

    /**
   * Merge several pending STI expenses of ONE client into a single cash payment.
   */
  async confirmMergedPayment(dto: MergeConfirmPaymentDto, user: any) {
    try {
      const actor = await this.resolveActor(user);
      const ids = [...new Set(dto.expenseIds)];

      const expenses = await this.cashierRepository.findExpensesByIds(ids);
      if (expenses.length !== ids.length) {
        throw new NotFoundException('One or more expenses were not found.');
      }

      for (const e of expenses) {
        if (e.approvalStatus !== 'APPROVED') {
          throw new BadRequestException(`Expense ${e.expenseNo} is not approved.`);
        }
        if (e.invoiceStatus === 'PAID') {
          throw new BadRequestException(`Expense ${e.expenseNo} is already paid.`);
        }
      }

      const first = expenses[0];
      if (expenses.some((e) => Number(e.clientId) !== Number(first.clientId))) {
        throw new BadRequestException('All merged expenses must belong to the same client.');
      }
      if (expenses.some((e) => String(e.companyKey ?? '') !== String(first.companyKey ?? ''))) {
        throw new BadRequestException('All merged expenses must belong to the same company.');
      }

      const total = expenses.reduce((s, e) => s + Number(e.expenseAmount ?? 0), 0);
      if (total <= 0) throw new BadRequestException('Total amount must be greater than zero.');

      const clientName = first.clientName ?? '';
      const narration =
        dto.narration?.trim() ||
        `Cash paid - ${expenses.length} STI expenses merged${clientName ? ` - ${clientName}` : ''}`;
      let currency = 'BIF';
      try {
        currency = await this.companyService.getDefaultCurrency(
          first.companyKey ?? undefined,
        );
      } catch {
        // Keep the existing BIF fallback if the company currency is unavailable.
      }

      const payloads: CreateStiExpenseDetailsPayload[] = expenses.map((e) => ({
        expenseId: e.id,
        expenseNo: e.expenseNo ?? '',
        salesInvoiceId: e.salesInvoiceId,
        salesInvoiceNo: e.salesInvoiceNo ?? '',
        companyKey: e.companyKey ?? '',
        clientId: e.clientId,
        clientName: e.clientName ?? '',
        contactPersonId: e.contactPersonId,
        contactPersonName: e.contactPersonName ?? '',
        expenseAmount: Number(e.expenseAmount ?? 0),
        expenseType: e.expenseType ?? '',
        expenseStatus: e.invoiceStatus ?? '',
        paymentDate: dto.paymentDate,
        remarks: narration,
        receiptNo: null, // set to CT-<id> inside the repository
        paidBy: actor.id,
        paidByName: actor.name,
        paymentStatus: 'PAID',
        sourceSystem: 'SALES',
        sourceExpenseId: e.id,
        r1: e.r1 ?? null,
        r2: e.r2 ?? null,
      }));

      const { cashTransactionId, groupNo } = await this.cashierRepository.createMergedPayments(
        payloads,
        {
          companyKey: first.companyKey != null ? Number(first.companyKey) : null,
          clientId: first.clientId,
          clientName,
          paymentDate: dto.paymentDate,
          total,
          currency,
          receiverName: dto.receiverName.trim(),
          narration,
          paidBy: actor.id,
          paidByName: actor.name,
        },
        (manager) =>
          this.cashTxRepo.insert(
            {
              source_type: 'SI_EXPENSE',
              direction: 'OUT',
              source_id: first.id, // anchor = first expense; all are linked via receipt_no
              source_ref: expenses.map((e) => e.expenseNo).join(', ').slice(0, 100),
              company_key: first.companyKey != null ? Number(first.companyKey) : null,
              payment_date: dto.paymentDate,
              amount: total,
              currency_code: currency,
              local_currency: currency,
              exchange_rate: 1,
              local_amount: total,
              narration,
              receiver_name: dto.receiverName.trim(),
              paid_by: actor.id,
            },
            manager,
          ),
      );

      await this.cashierRepository.markSalesStiInvoicesPaid(ids, {
        paidBy: actor.id,
        paymentDate: dto.paymentDate,
      });

      return {
        success: true,
        message: `${expenses.length} STI expenses paid in one payment.`,
        data: {
          cashTransactionId,
          expenseIds: ids,
          groupNo,
          count: expenses.length,
          totalAmount: total,
          clientName,
        },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `confirmMergedPayment failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Internal server error', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getStiCashEligibleInvoices(q: StiCashEligibleInvoicesQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 200;
    const { rows, total } = await this.cashierRepository.findStiCashEligibleInvoices({
      ...q,
      page,
      limit,
    });

    return {
      success: true,
      data: rows.map((row: any) => ({
        expenseId: Number(row.expenseId),
        expenseNo: row.expenseNo ?? '',
        salesInvoiceNo: row.salesInvoiceNo ?? '',
        clientId: row.clientId != null ? Number(row.clientId) : null,
        clientName: row.clientName ?? '',
        contactPersonName: row.contactPersonName ?? '',
        groupAmount: Number(row.groupAmount ?? 0),
        allocatedAmount: Number(row.allocatedAmount ?? 0),
        jvCount: Number(row.jvCount ?? 0),
        paymentStatus: row.paymentStatus ?? 'PENDING',
        paymentDate: row.paymentDate ?? null,
        paidAt: row.paidAt ?? null,
        paidByName: row.paidByName ?? null,
        expenseType: row.expenseType ?? '',
      })),
      pagination: {
        page,
        limit,
        total,
        pages: limit > 0 ? Math.ceil(total / limit) : 0,
      },
    };
  }

  async markStiCashInvoicePaid(
    expenseId: number,
    paymentDate: string,
    user: any,
  ) {
    const actor = await this.resolveActor(user);
    const data = await this.cashierRepository.markStiCashInvoicePaid(expenseId, {
      paymentDate,
      paidBy: actor.id,
      paidByName: actor.name,
    });
    return {
      success: true,
      message: 'STI invoice marked as paid.',
      data,
    };
  }

  async getStiCashHistory(q: {
    search?: string;
    fromDate?: string;
    toDate?: string;
    clientId?: number;
    page: number;
    limit: number;
  }) {
    const { rows, total } = await this.cashierRepository.findStiPaymentGroups(q);
    return {
      success: true,
      data: rows.map((r: any) => ({
        id: Number(r.id),
        groupNo: r.group_no,
        clientId: r.client_id,
        clientName: r.client_name,
        cashTransactionId:
          r.cash_transaction_id != null ? Number(r.cash_transaction_id) : null,
        paymentDate: r.payment_date,
        count: Number(r.expense_count),
        totalAmount: Number(r.computed_group_total ?? r.total_amount ?? 0),
        postedAmount: Number(r.computed_group_posted ?? r.posted_amount ?? 0),
        currency: r.currency_code,
        receiverName: r.receiver_name,
        narration: r.narration,
        paidByName: r.paid_by_name,
        status: r.status,
        expenseNos: r.expense_nos ?? '',
        remainingAmount: Number(
          r.computed_remaining_amount ?? r.remaining_amount ?? 0,
        ),
        postedCount: Number(r.posted_count ?? 0),
        accountingStatus:
          Number(r.computed_remaining_amount ?? r.remaining_amount ?? 0) <= 0.01 ? 'POSTED'
          : Number(r.posted_count) > 0 ? 'PARTIAL'
          : 'PENDING',
      })),
      pagination: {
        page: q.page,
        limit: q.limit,
        total,
        pages: Math.ceil(total / q.limit) || 0,
      },
    };
  }

  async getStiCashHistoryItems(groupId: number) {
    const rows = await this.cashierRepository.findStiPaymentGroupItems(groupId);
    return rows.map((i: any) => ({
      id: Number(i.id),
      expenseNo: i.expense_no,
      salesInvoiceNo: i.sales_invoice_no,
      contactPerson: i.contact_person_name,
      expenseType: i.expense_type,
      amount: Number(i.amount),
    }));
  }
}