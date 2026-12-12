// src/modules/accounting/voucher/services/voucher.service.ts
// top of file
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, QueryRunner } from 'typeorm';

import { JournalRepository } from '../repositories/journal.repository';
import { VoucherNumberService } from './voucher-number.service';
import { VoucherQueryDto } from '../dto/voucher-query.dto';
import { UpdateVoucherDto } from '../dto/update-voucher.dto';
import { CreateReceiptVoucherDto } from '../dto/create-receipt-voucher.dto';
import { CreatePaymentVoucherDto } from '../dto/create-payment-voucher.dto';
import { CreateContraVoucherDto } from '../dto/create-contra-voucher.dto';
import { CreateJournalVoucherDto } from '../dto/create-journal-voucher.dto';
import { PostingService } from './posting.service';
import { PostVoucherDto } from '../dto/post-voucher.dto';

import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import * as crypto from 'crypto';
import { getBusinessToday } from '../../../../common/date/business-date.util';

@Injectable()
export class VoucherService {
  private readonly logger = new Logger(VoucherService.name);

  constructor(
    private readonly journalRepository: JournalRepository,
    private readonly voucherNumService: VoucherNumberService,
    private readonly postingService: PostingService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Safe string conversion for values that may come back from the DB as
   * Date, string, number or null depending on the column type / driver.
   */
  private toSafeString(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) {
      return isNaN(value.getTime()) ? '' : value.toISOString();
    }
    return String(value);
  }

  async getJournals(query: VoucherQueryDto) {
    const { journals, total } = await this.journalRepository.getJournals(query);

    const data = journals.map((j: any) => {
      const debitTotal = (j.lines || []).reduce(
        (sum: number, line: any) => sum + Number(line.debit || 0),
        0,
      );

      const creditTotal = (j.lines || []).reduce(
        (sum: number, line: any) => sum + Number(line.credit || 0),
        0,
      );

      const amount = Math.max(debitTotal, creditTotal);

      const isReversal = this.toSafeString(j.reference_number).startsWith('REV-');
      const isPosted = j.is_posted ?? false;

      const status = isReversal
        ? 'reversed'
        : isPosted
        ? 'posted'
        : 'draft';

      let particulars = j.description || '';

      if (!particulars && j.lines?.length) {
        particulars = [...new Set(
          j.lines
            .filter((l: any) => l.account?.name)
            .map((l: any) => l.account.name)
        )].join(', ');
      }

      return {
        id: j.id,
        date: j.date,
        description: j.description,
        particulars,
        reference_type: j.reference_type,
        reference_number: j.reference_number,
        voucher_number: j.voucher_number,
        voucher_type: j.voucher_type || 'JOURNAL',
        amount,
        source: j.reference_type,
        is_posted: isPosted,
        is_system_generated: j.is_system_generated ?? false,
        is_reversal: isReversal,
        status,
        posted_at: j.posted_at,
      };
    });

    return {
      data,
      total,
      limit: query.limit || 20,
      offset: query.offset || 0,
      page: Math.floor((query.offset || 0) / (query.limit || 20)) + 1,
      total_pages: Math.ceil(total / (query.limit || 20)),
    };
  }

  async updateManualJournal(id: number, payload: UpdateVoucherDto) {
    const journal = await this.journalRepository.findOne({
      where: { id },
      relations: {
        lines: true,
      },
    });

    if (!journal) {
      throw new NotFoundException(`Journal with ID ${id} not found`);
    }

    if ((journal as any).is_posted) {
      throw new BadRequestException('Cannot edit a posted journal');
    }

    let totalDebit = 0;
    let totalCredit = 0;

    for (const ln of payload.lines) {
      const debit = Number(ln.debit || 0);
      const credit = Number(ln.credit || 0);

      if (debit > 0 && credit > 0) {
        throw new BadRequestException('A line cannot have both debit and credit amounts');
      }
      if (debit + credit <= 0) {
        throw new BadRequestException('Line amount must be greater than zero');
      }

      totalDebit += debit;
      totalCredit += credit;

      const acc = await this.dataSource.getRepository(ChartOfAccount).findOne({
        where: { id: ln.account_id },
      });

      if (!acc) {
        throw new BadRequestException(`Account ${ln.account_id} not found`);
      }
      if (!acc.allow_posting || acc.is_group) {
        throw new BadRequestException(`Account ${ln.account_id} is not a valid posting ledger`);
      }
    }

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Total debit must equal total credit');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      journal.date = payload.date;
      journal.description = payload.narration;

      // FIX: `reference` is free text (e.g. "INV-123"), so it belongs in
      // reference_number. reference_id is numeric and must not be overwritten
      // with free text (it was previously set to payload.reference).
      (journal as any).reference_number =
        payload.reference || journal.voucher_number;
      (journal as any).fiscal_period_id = payload.fiscal_period_id;

      if (payload.company_key) {
        (journal as any).company_key = payload.company_key;
      }

      await queryRunner.manager.save(JournalEntry, journal);
      await queryRunner.manager.delete(JournalLine, { journal_id: journal.id });

      const newLines = payload.lines.map((ln) => {
        const line = new JournalLine();
        line.journal_id = journal.id;
        line.account_id = ln.account_id;
        line.debit = ln.debit || 0;
        line.credit = ln.credit || 0;
        line.line_description = ln.line_narration || '';
        line.fiscal_period_id = payload.fiscal_period_id;
        return line;
      });

      await queryRunner.manager.save(JournalLine, newLines);
      await queryRunner.commitTransaction();

      return {
        id: journal.id,
        voucher_number: journal.voucher_number,
        voucher_type: journal.voucher_type,
        status: 'draft',
        message: 'Journal voucher updated successfully',
      };
    } catch (err: any) {
      await queryRunner.rollbackTransaction();
      throw new BadRequestException(`Failed to update manual journal: ${err.message}`);
    } finally {
      await queryRunner.release();
    }
  }

  async getJournalDetail(id: number) {
    try {
      // Same query-builder join the list endpoint uses (known to work),
      // instead of findOne + relations.
      const journal = await this.journalRepository
        .createQueryBuilder('journal')
        .leftJoinAndSelect('journal.lines', 'lines')
        .leftJoinAndSelect('lines.account', 'account')
        .where('journal.id = :id', { id })
        .orderBy('lines.id', 'ASC')
        .getOne();

      if (!journal) {
        throw new NotFoundException(`Journal ${id} not found`);
      }

      const isReversal =
        this.toSafeString(journal.reference_number).startsWith('REV-') ||
        journal.voucher_type === 'REVERSAL' ||
        (journal as any).source === 'MANUAL_REVERSE';

      const isPosted = journal.is_posted ?? false;

      const status = isReversal
        ? 'reversed'
        : isPosted
          ? 'posted'
          : 'draft';

      // Calculate totals (same logic as list)
      const lines = journal.lines || [];
      const debitTotal = lines.reduce(
        (sum, line) => sum + Number(line.debit || 0),
        0,
      );
      const creditTotal = lines.reduce(
        (sum, line) => sum + Number(line.credit || 0),
        0,
      );
      const amount = Math.max(debitTotal, creditTotal);

      const fx = await this.resolveFxDetails(journal);

      const postedAt = (journal as any).posted_at;

      return {
        id: journal.id,
        date: journal.date,
        voucher_number: journal.voucher_number,
        voucher_type: journal.voucher_type || 'JOURNAL',
        description: journal.description,
        narration: journal.description,
        reference_type: journal.reference_type,
        reference_id: journal.reference_id,
        reference_number: journal.reference_number,
        source: journal.reference_type,
        is_posted: isPosted,
        is_system_generated: journal.is_system_generated ?? false,
        is_reversal: isReversal,
        status,
        posted_at: postedAt ? this.toSafeString(postedAt) : null,
        posted_by: (journal as any).posted_by ?? null,
        amount,
        fiscal_period_id: journal.fiscal_period_id,
        company_id: (journal as any).company_id ?? null,
        branch_id: (journal as any).branch_id ?? null,
        currency: (journal as any).currency ?? null,
        fx, // ← null when not applicable, otherwise conversion breakdown below
        lines: lines.map((line) => ({
          id: line.id,
          account_id: line.account_id,
          account_code: line.account?.code || null,
          account_name: line.account?.name || null,
          debit: Number(line.debit || 0),
          credit: Number(line.credit || 0),
          description: line.line_description || '',
          line_narration: line.line_description || '',
        })),
      };
    } catch (err: any) {
      // Log the real cause so the 500 is diagnosable from the API console.
      this.logger.error(
        `getJournalDetail(${id}) failed: ${err?.message}`,
        err?.stack,
      );
      // Keep intended 404/400 responses as they are; rethrow anything else.
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  async createReceipt(
    dto: CreateReceiptVoucherDto,
  ) {
    const queryRunner =
      this.dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // =====================================================
      // BASIC VALIDATION
      // =====================================================

      if (!dto.lines || dto.lines.length < 2) {
        throw new BadRequestException(
          'Receipt voucher requires minimum 2 lines',
        );
      }

      if (!dto.fiscal_period_id) {
        throw new BadRequestException(
          'Fiscal period is required',
        );
      }

      // =====================================================
      // CALCULATE TOTALS
      // =====================================================

      let totalDebit = 0;
      let totalCredit = 0;

      for (const line of dto.lines) {
        totalDebit += Number(line.debit || 0);
        totalCredit += Number(line.credit || 0);
      }

      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new BadRequestException(
          'Debit and Credit totals do not match',
        );
      }

      if (totalDebit <= 0) {
        throw new BadRequestException(
          'Voucher amount must be greater than zero',
        );
      }

      // =====================================================
      // FIND DEBIT / CREDIT LINE
      // =====================================================

      const debitLine = dto.lines.find(
        (x) => Number(x.debit || 0) > 0,
      );

      const creditLine = dto.lines.find(
        (x) => Number(x.credit || 0) > 0,
      );

      if (!debitLine) {
        throw new BadRequestException(
          'Debit line not found',
        );
      }

      if (!creditLine) {
        throw new BadRequestException(
          'Credit line not found',
        );
      }

      // =====================================================
      // VALIDATE ACCOUNTS
      // =====================================================

      const coaRepo =
        queryRunner.manager.getRepository(
          ChartOfAccount,
        );

      const drAccount = await coaRepo.findOne({
        where: {
          id: debitLine.account_id,
        },
      });

      if (!drAccount) {
        throw new BadRequestException(
          'Debit account not found',
        );
      }

      const crAccount = await coaRepo.findOne({
        where: {
          id: creditLine.account_id,
        },
      });

      if (!crAccount) {
        throw new BadRequestException(
          'Credit account not found',
        );
      }

      if (drAccount.id === crAccount.id) {
        throw new BadRequestException(
          'Debit and Credit account cannot be same',
        );
      }

      // =====================================================
      // DEBIT ACCOUNT MUST BE CASH/BANK
      // =====================================================

      if (
        drAccount.account_type?.toUpperCase() !==
          'ASSET' ||
        drAccount.is_group ||
        !drAccount.allow_posting
      ) {
        throw new BadRequestException(
          'Debit account must be a valid Cash/Bank posting ledger',
        );
      }

      const debitAccountName =
        (drAccount.name || '').toLowerCase();

      if (
        !debitAccountName.includes('cash') &&
        !debitAccountName.includes('bank')
      ) {
        throw new BadRequestException(
          'Debit account must be Cash or Bank ledger',
        );
      }

      // =====================================================
      // CREDIT ACCOUNT MUST BE NON CASH/BANK
      // =====================================================

      if (
        crAccount.is_group ||
        !crAccount.allow_posting
      ) {
        throw new BadRequestException(
          'Credit account must be a valid posting ledger',
        );
      }

      const creditAccountName =
        (crAccount.name || '').toLowerCase();

      if (
        creditAccountName.includes('cash') ||
        creditAccountName.includes('bank')
      ) {
        throw new BadRequestException(
          'Credit account cannot be Cash/Bank ledger',
        );
      }

      // =====================================================
      // DETERMINE VOUCHER TYPE
      // =====================================================

      let voucherType = 'BANK_RECEIPT';

      if (
        debitAccountName.includes('cash')
      ) {
        voucherType = 'CASH_RECEIPT';
      } else if (
        debitAccountName.includes('bank')
      ) {
        voucherType = 'BANK_RECEIPT';
      }

      // =====================================================
      // GENERATE VOUCHER NUMBER
      // =====================================================

      const voucherNumber =
        await this.voucherNumService.generateVoucherNumber(
          voucherType,
          dto.date,
        );

      // =====================================================
      // CREATE JOURNAL HEADER
      // =====================================================

      const journal =
        queryRunner.manager.create(
          JournalEntry,
          {
            date: dto.date,

            description:
              dto.narration ||
              `Being amount received towards ${crAccount.name}`,

            voucher_type:
              voucherType,

            voucher_number:
              voucherNumber,

            reference_type:
              'MANUAL_RECEIPT',

            reference_number:
              voucherNumber,

            fiscal_period_id:
              dto.fiscal_period_id,

            is_posted: false,

            is_system_generated: false,
          },
        );

      const savedJournal =
        await queryRunner.manager.save(
          JournalEntry,
          journal,
        );

        savedJournal.reference_id =
          savedJournal.id;

        await queryRunner.manager.save(
          JournalEntry,
          savedJournal,
        );

      // =====================================================
      // CREATE JOURNAL LINES
      // =====================================================

      const journalLines =
        dto.lines.map((line) =>
          queryRunner.manager.create(
            JournalLine,
            {
              journal_id:
                savedJournal.id,

              account_id:
                line.account_id,

              debit: Number(
                line.debit || 0,
              ),

              credit: Number(
                line.credit || 0,
              ),

              line_description:
                line.line_narration || '',

              fiscal_period_id:
                dto.fiscal_period_id,
            },
          ),
        );

      await queryRunner.manager.save(
        JournalLine,
        journalLines,
      );

      await queryRunner.commitTransaction();

      return {
        id: savedJournal.id,
        voucher_no:
          voucherNumber,

        voucher_number:
          voucherNumber,

        voucher_type:
          voucherType,

        status: 'draft',

        message:
          'Receipt voucher created successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async createPayment(
    dto: CreatePaymentVoucherDto,
  ) {
    const queryRunner =
      this.dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // =====================================================
      // BASIC VALIDATION
      // =====================================================

      if (!dto.lines || dto.lines.length < 2) {
        throw new BadRequestException(
          'Payment voucher requires at least 2 lines',
        );
      }

      if (!dto.fiscal_period_id) {
        throw new BadRequestException(
          'Fiscal period is required',
        );
      }

      // =====================================================
      // CALCULATE TOTALS
      // =====================================================

      let totalDebit = 0;
      let totalCredit = 0;

      for (const line of dto.lines) {
        const debit = Number(line.debit || 0);
        const credit = Number(line.credit || 0);

        if (debit > 0 && credit > 0) {
          throw new BadRequestException(
            'A line cannot contain both debit and credit',
          );
        }

        if (debit + credit <= 0) {
          throw new BadRequestException(
            'Line amount must be greater than zero',
          );
        }

        totalDebit += debit;
        totalCredit += credit;
      }

      if (
        Math.abs(
          totalDebit - totalCredit,
        ) > 0.01
      ) {
        throw new BadRequestException(
          'Debit and Credit totals do not match',
        );
      }

      if (totalDebit <= 0) {
        throw new BadRequestException(
          'Voucher amount must be positive',
        );
      }

      // =====================================================
      // FIND DEBIT/CREDIT SIDES
      // =====================================================

      const debitLines =
        dto.lines.filter(
          (x) => Number(x.debit || 0) > 0,
        );

      const creditLines =
        dto.lines.filter(
          (x) => Number(x.credit || 0) > 0,
        );

      if (debitLines.length === 0) {
        throw new BadRequestException(
          'At least one debit line is required',
        );
      }

      if (creditLines.length === 0) {
        throw new BadRequestException(
          'At least one credit line is required',
        );
      }

      const debitLine =
        debitLines[0];

      const creditLine =
        creditLines[0];

      // =====================================================
      // ACCOUNT VALIDATION
      // =====================================================

      const coaRepo =
        queryRunner.manager.getRepository(
          ChartOfAccount,
        );

      const drAcc =
        await coaRepo.findOne({
          where: {
            id: debitLine.account_id,
          },
        });

      if (!drAcc) {
        throw new BadRequestException(
          'Debit account not found',
        );
      }

      const crAcc =
        await coaRepo.findOne({
          where: {
            id: creditLine.account_id,
          },
        });

      if (!crAcc) {
        throw new BadRequestException(
          'Credit account not found',
        );
      }

      if (drAcc.id === crAcc.id) {
        throw new BadRequestException(
          'Debit and Credit accounts cannot be the same',
        );
      }

      // =====================================================
      // CREDIT MUST BE CASH/BANK
      // =====================================================

      if (
        crAcc.account_type?.toUpperCase() !==
          'ASSET' ||
        crAcc.is_group ||
        !crAcc.allow_posting
      ) {
        throw new BadRequestException(
          'Credit account must be a valid Cash/Bank posting ledger',
        );
      }

      const creditAccountName =
        (crAcc.name || '')
          .toLowerCase();

      if (
        !creditAccountName.includes(
          'cash',
        ) &&
        !creditAccountName.includes(
          'bank',
        )
      ) {
        throw new BadRequestException(
          'Credit account must be Cash or Bank ledger',
        );
      }

      // =====================================================
      // DEBIT MUST BE NON CASH/BANK
      // =====================================================

      if (
        drAcc.is_group ||
        !drAcc.allow_posting
      ) {
        throw new BadRequestException(
          'Debit account must be a valid posting ledger',
        );
      }

      const debitAccountName =
        (drAcc.name || '')
          .toLowerCase();

      if (
        debitAccountName.includes(
          'cash',
        ) ||
        debitAccountName.includes(
          'bank',
        )
      ) {
        throw new BadRequestException(
          'Debit account cannot be Cash/Bank ledger',
        );
      }

      // =====================================================
      // DETERMINE VOUCHER TYPE
      // =====================================================

      const voucherType =
        creditAccountName.includes(
          'cash',
        )
          ? 'CASH_PAYMENT'
          : 'BANK_PAYMENT';

      const voucherNumber =
        await this.voucherNumService.generateVoucherNumber(
          voucherType,
          dto.date,
        );

      const narration =
        dto.narration ||
        `Being amount paid towards ${drAcc.name}`;

      // =====================================================
      // CREATE JOURNAL HEADER
      // =====================================================

      const journal =
        queryRunner.manager.create(
          JournalEntry,
          {
            date: dto.date,

            description:
              narration,

            voucher_type:
              voucherType,

            voucher_number:
              voucherNumber,

            reference_type:
              'MANUAL_PAYMENT',

            reference_number:
              voucherNumber,

            fiscal_period_id:
              dto.fiscal_period_id,

            is_posted: false,

            is_system_generated:
              false,
          },
        );

      const savedJournal =
        await queryRunner.manager.save(
          JournalEntry,
          journal,
        );
        savedJournal.reference_id =
          savedJournal.id;

        await queryRunner.manager.save(
          JournalEntry,
          savedJournal,
        );

      // =====================================================
      // CREATE JOURNAL LINES
      // =====================================================

      const journalLines =
        dto.lines.map((line) =>
          queryRunner.manager.create(
            JournalLine,
            {
              journal_id:
                savedJournal.id,

              account_id:
                line.account_id,

              debit: Number(
                line.debit || 0,
              ),

              credit: Number(
                line.credit || 0,
              ),

              line_description:
                line.line_narration ||
                '',

              fiscal_period_id:
                dto.fiscal_period_id,
            },
          ),
        );

      await queryRunner.manager.save(
        JournalLine,
        journalLines,
      );

      await queryRunner.commitTransaction();

      return {
        id: savedJournal.id,

        voucher_no:
          voucherNumber,

        voucher_number:
          voucherNumber,

        voucher_type:
          voucherType,

        status: 'draft',

        message:
          'Payment voucher created successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async createContra(
    dto: CreateContraVoucherDto,
  ) {
    const queryRunner =
      this.dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // =====================================================
      // BASIC VALIDATION
      // =====================================================

      if (!dto.lines || dto.lines.length < 2) {
        throw new BadRequestException(
          'Contra voucher requires at least 2 lines',
        );
      }

      if (!dto.fiscal_period_id) {
        throw new BadRequestException(
          'Fiscal period is required',
        );
      }

      // =====================================================
      // VALIDATE AMOUNTS
      // =====================================================

      let totalDebit = 0;
      let totalCredit = 0;

      for (const line of dto.lines) {
        const debit = Number(
          line.debit || 0,
        );

        const credit = Number(
          line.credit || 0,
        );

        if (
          debit > 0 &&
          credit > 0
        ) {
          throw new BadRequestException(
            'A line cannot contain both debit and credit',
          );
        }

        if (
          debit + credit <= 0
        ) {
          throw new BadRequestException(
            'Line amount must be greater than zero',
          );
        }

        totalDebit += debit;
        totalCredit += credit;
      }

      if (
        Math.abs(
          totalDebit - totalCredit,
        ) > 0.01
      ) {
        throw new BadRequestException(
          'Debit and Credit totals do not match',
        );
      }

      if (totalDebit <= 0) {
        throw new BadRequestException(
          'Voucher amount must be positive',
        );
      }

      // =====================================================
      // FIND DEBIT / CREDIT SIDES
      // =====================================================

      const debitLines =
        dto.lines.filter(
          (x) =>
            Number(x.debit || 0) > 0,
        );

      const creditLines =
        dto.lines.filter(
          (x) =>
            Number(x.credit || 0) > 0,
        );

      if (
        debitLines.length === 0 ||
        creditLines.length === 0
      ) {
        throw new BadRequestException(
          'Contra voucher must have at least one debit and one credit line',
        );
      }

      const debitLine =
        debitLines[0];

      const creditLine =
        creditLines[0];

      // =====================================================
      // ACCOUNT VALIDATION
      // =====================================================

      const coaRepo =
        queryRunner.manager.getRepository(
          ChartOfAccount,
        );

      const toAcc =
        await coaRepo.findOne({
          where: {
            id: debitLine.account_id,
          },
        });

      const fromAcc =
        await coaRepo.findOne({
          where: {
            id: creditLine.account_id,
          },
        });

      if (!toAcc) {
        throw new BadRequestException(
          'Debit (To) account not found',
        );
      }

      if (!fromAcc) {
        throw new BadRequestException(
          'Credit (From) account not found',
        );
      }

      if (
        toAcc.id === fromAcc.id
      ) {
        throw new BadRequestException(
          'From and To accounts cannot be the same',
        );
      }

      // =====================================================
      // BOTH ACCOUNTS MUST BE CASH/BANK
      // =====================================================

      const accounts = [
        {
          account: fromAcc,
          label: 'From',
        },
        {
          account: toAcc,
          label: 'To',
        },
      ];

      for (const item of accounts) {
        const account =
          item.account;

        if (
          account.account_type?.toUpperCase() !==
            'ASSET' ||
          account.is_group ||
          !account.allow_posting
        ) {
          throw new BadRequestException(
            `${item.label} account must be a valid Cash/Bank posting ledger`,
          );
        }

        const accountName =
          (
            account.name || ''
          ).toLowerCase();

        if (
          !accountName.includes(
            'cash',
          ) &&
          !accountName.includes(
            'bank',
          )
        ) {
          throw new BadRequestException(
            `${item.label} account must be Cash or Bank ledger`,
          );
        }
      }

      // =====================================================
      // GENERATE VOUCHER NUMBER
      // =====================================================

      const voucherType =
        'CONTRA';

      const voucherNumber =
        await this.voucherNumService.generateVoucherNumber(
          voucherType,
          dto.date,
        );

      const narration =
        dto.narration ||
        `Being amount transferred from ${fromAcc.name} to ${toAcc.name}`;

      // =====================================================
      // CREATE JOURNAL HEADER
      // =====================================================

      const journal =
        queryRunner.manager.create(
          JournalEntry,
          {
            date: dto.date,

            description:
              narration,

            voucher_type:
              voucherType,

            voucher_number:
              voucherNumber,

            reference_type:
              'MANUAL_CONTRA',

            reference_number:
              voucherNumber,

            fiscal_period_id:
              dto.fiscal_period_id,

            is_posted: false,

            is_system_generated:
              false,
          },
        );

      const savedJournal =
        await queryRunner.manager.save(
          JournalEntry,
          journal,
        );
        savedJournal.reference_id =
          savedJournal.id;

        await queryRunner.manager.save(
          JournalEntry,
          savedJournal,
        );

      // =====================================================
      // CREATE JOURNAL LINES
      // =====================================================

      const journalLines =
        dto.lines.map((line) =>
          queryRunner.manager.create(
            JournalLine,
            {
              journal_id:
                savedJournal.id,

              account_id:
                line.account_id,

              debit: Number(
                line.debit || 0,
              ),

              credit: Number(
                line.credit || 0,
              ),

              line_description:
                line.line_narration ||
                '',

              fiscal_period_id:
                dto.fiscal_period_id,
            },
          ),
        );

      await queryRunner.manager.save(
        JournalLine,
        journalLines,
      );

      await queryRunner.commitTransaction();

      return {
        id: savedJournal.id,

        voucher_no:
          voucherNumber,

        voucher_number:
          voucherNumber,

        voucher_type:
          voucherType,

        status: 'draft',

        message:
          'Contra voucher created successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async createManualJournal(
    dto: CreateJournalVoucherDto,
    transaction?: QueryRunner,
  ) {
    const ownsQueryRunner = transaction === undefined;
    const queryRunner = transaction ?? this.dataSource.createQueryRunner();

    if (ownsQueryRunner) {
      await queryRunner.connect();
      await queryRunner.startTransaction();
    } else if (!queryRunner.isTransactionActive) {
      throw new Error('Manual journal creation requires an active transaction.');
    }

    try {
      // =====================================================
      // BASIC VALIDATION
      // =====================================================

      if (!dto.lines || dto.lines.length < 2) {
        throw new BadRequestException(
          'At least two lines are required',
        );
      }

      if (!dto.fiscal_period_id) {
        throw new BadRequestException(
          'Fiscal period is required',
        );
      }

      // =====================================================
      // DATE VALIDATION
      // Must be a real calendar date in YYYY-MM-DD form.
      // Prevents 0000-00-00 rows and wrong-year voucher
      // numbers (e.g. BP-000001-2001) from bad callers.
      // =====================================================

      if (
        typeof dto.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dto.date)
      ) {
        throw new BadRequestException(
          `Invalid voucher date "${dto.date}". Expected YYYY-MM-DD`,
        );
      }

      const parsedDate = new Date(`${dto.date}T00:00:00Z`);
      if (
        isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== dto.date
      ) {
        throw new BadRequestException(
          `Invalid voucher date "${dto.date}". Not a real calendar date`,
        );
      }

      // =====================================================
      // VALIDATE LINES
      // =====================================================

      const coaRepo =
        queryRunner.manager.getRepository(
          ChartOfAccount,
        );

      let totalDebit = 0;
      let totalCredit = 0;

      for (const line of dto.lines) {
        if (!line.account_id) {
          throw new BadRequestException(
            'Each line must have account_id',
          );
        }

        const debit = Number(
          line.debit || 0,
        );

        const credit = Number(
          line.credit || 0,
        );

        if (
          debit > 0 &&
          credit > 0
        ) {
          throw new BadRequestException(
            'A line cannot have both debit and credit amounts',
          );
        }

        if (
          debit + credit <= 0
        ) {
          throw new BadRequestException(
            'Line amount must be greater than zero',
          );
        }

        totalDebit += debit;
        totalCredit += credit;

        const account =
          await coaRepo.findOne({
            where: {
              id: line.account_id,
            },
          });

        if (!account) {
          throw new BadRequestException(
            `Account ${line.account_id} not found`,
          );
        }

        if (
          account.is_group ||
          !account.allow_posting
        ) {
          throw new BadRequestException(
            `Account ${line.account_id} is not a valid posting ledger`,
          );
        }
      }

      if (
        Math.abs(
          totalDebit - totalCredit,
        ) > 0.01
      ) {
        throw new BadRequestException(
          'Total debit must equal total credit',
        );
      }

      // =====================================================
      // VOUCHER NUMBER
      // =====================================================

      const voucherType = (
        dto.voucher_type || 'JOURNAL'
      ).toUpperCase();

      const voucherNumber =
        await this.voucherNumService.generateVoucherNumber(
          voucherType,
          dto.date,
          queryRunner,
        );

      // =====================================================
      // JOURNAL HEADER
      // =====================================================

      const journal =
        queryRunner.manager.create(
          JournalEntry,
          {
            date: dto.date,

            description:
              dto.narration || '',

            voucher_type:
              voucherType,

            voucher_number:
              voucherNumber,

            reference_type:
              'MANUAL_JOURNAL',

            reference_number:
              dto.reference ||
              voucherNumber,

            fiscal_period_id:
              dto.fiscal_period_id,

            is_posted: false,

            is_system_generated:
              false,
          },
        );

      const savedJournal =
        await queryRunner.manager.save(
          JournalEntry,
          journal,
        );

      savedJournal.reference_id =
        savedJournal.id;

      await queryRunner.manager.save(
        JournalEntry,
        savedJournal,
      );

      // =====================================================
      // JOURNAL LINES
      // =====================================================

      const journalLines =
        dto.lines.map((line) =>
          queryRunner.manager.create(
            JournalLine,
            {
              journal_id:
                savedJournal.id,

              account_id:
                line.account_id,

              debit: Number(
                line.debit || 0,
              ),

              credit: Number(
                line.credit || 0,
              ),

              line_description:
                line.line_narration ||
                '',

              fiscal_period_id:
                dto.fiscal_period_id,
            },
          ),
        );

      await queryRunner.manager.save(
        JournalLine,
        journalLines,
      );

      if (ownsQueryRunner) {
        await queryRunner.commitTransaction();
      }

      return {
        id: savedJournal.id,

        voucher_number:
          savedJournal.voucher_number,

        voucher_type:
          savedJournal.voucher_type,

        status: 'draft',

        message:
          'Journal voucher created successfully',
      };
    } catch (error) {
      if (ownsQueryRunner) {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      if (ownsQueryRunner) {
        await queryRunner.release();
      }
    }
  }

  async postVoucher(
    voucherNumber: string,
    payload: PostVoucherDto,
  ) {
    const journalRepo =
      this.dataSource.getRepository(
        JournalEntry,
      );

    let journal =
      await journalRepo.findOne({
        where: {
          voucher_number:
            voucherNumber,
        },
      });

    // =====================================================
    // LEGACY SUPPORT
    // JRN-000001
    // =====================================================

    if (
      !journal &&
      voucherNumber.startsWith(
        'JRN-',
      )
    ) {
      try {
        const legacyId =
          parseInt(
            voucherNumber
              .replace(
                'JRN-',
                '',
              )
              .replace(
                /^0+/,
                '',
              ),
            10,
          );

        if (
          !isNaN(legacyId)
        ) {
          journal =
            await journalRepo.findOne({
              where: {
                id: legacyId,
              },
            });
        }
      } catch {
        // ignore legacy parse errors
      }
    }

    // =====================================================
    // JOURNAL NOT FOUND
    // =====================================================

    if (!journal) {
      throw new NotFoundException(
        `Voucher ${voucherNumber} not found`,
      );
    }

    // =====================================================
    // ALREADY POSTED
    // =====================================================

    if (journal.is_posted) {
      throw new BadRequestException(
        'Voucher is already posted',
      );
    }

    // =====================================================
    // SYSTEM GENERATED VOUCHERS
    // =====================================================

    if (
      journal.is_system_generated
    ) {
      throw new ForbiddenException(
        'Cannot manually post system-generated vouchers',
      );
    }

    // =====================================================
    // POST JOURNAL
    // =====================================================

    const result =
      await this.postingService.postJournal(
        journal.id,
        payload?.user_id ?? 0,
        payload?.user_name ??
          'manual_user',
      );

    // =====================================================
    // RESPONSE
    // =====================================================

    return {
      voucher_number:
        journal.voucher_number,

      journal_id:
        journal.id,

      status:
        result.status,

      posted_at:
        result.posted_at,

      gl_count:
        result.gl_count,

      reference:
        result.reference,

      message:
        'Voucher posted successfully to general ledger',
    };
  }

  async deleteVoucher(journalId: number) {
    const queryRunner = this.dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const journal = await queryRunner.manager.findOne(JournalEntry, {
        where: { id: journalId },
      });

      if (!journal) {
        throw new NotFoundException(
          `Voucher ${journalId} not found`,
        );
      }

      if (journal.is_posted) {
        throw new BadRequestException(
          'Posted vouchers cannot be deleted.',
        );
      }

      await queryRunner.manager.delete(
        JournalLine,
        {
          journal_id: journal.id,
        },
      );

      await queryRunner.manager.delete(
        JournalEntry,
        {
          id: journal.id,
        },
      );

      await queryRunner.commitTransaction();

      return {
        id: journal.id,
        voucher_number: journal.voucher_number,
        voucher_type: journal.voucher_type,
        message: 'Voucher deleted successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async reverseVoucher(journalId: number) {
    const original = await this.journalRepository.findOne({
      where: { id: journalId },
      relations: { lines: true },
    });

    if (!original) {
      throw new NotFoundException(`Journal ${journalId} not found`);
    }

    if (!original.is_posted) {
      throw new BadRequestException('Can only reverse posted journals');
    }

    if (original.is_system_generated) {
      throw new BadRequestException('Cannot reverse system-generated journals');
    }

    if (this.toSafeString(original.reference_number).startsWith('REV-')) {
      throw new BadRequestException('Cannot reverse an already reversed entry');
    }

    if (!original.lines?.length) {
      throw new BadRequestException(`Journal ${journalId} has no lines to reverse`);
    }

    const randomSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const today = getBusinessToday();

    const generatedVoucherNo = await this.voucherNumService.generateVoucherNumber(
      'REVERSAL',
      today
    );

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let savedReversal: JournalEntry;

    try {
      const reversalJournal = queryRunner.manager.create(JournalEntry, {
        date: today,
        voucher_number: generatedVoucherNo,
        voucher_type: 'REVERSAL',
        description: `Reversal of journal #${original.id}`,
        reference_type: 'MANUAL_REVERSE',
        reference_id: original.id,                    // ← FIXED: Set reference_id
        reference_number: `REV-${original.id}-${randomSuffix}`,
        source: 'MANUAL_REVERSE',
        is_system_generated: false,
        is_posted: false,
        fiscal_period_id: original.fiscal_period_id,
      } as any);

      savedReversal = await queryRunner.manager.save(JournalEntry, reversalJournal);

      const reversalLines = original.lines.map((origLine) => {
        return queryRunner.manager.create(JournalLine, {
          journal_id: savedReversal.id,
          account_id: origLine.account_id,
          debit: origLine.credit,
          credit: origLine.debit,
          line_description: `Rev - ${origLine.line_description || 'Line'}`,
        });
      });

      await queryRunner.manager.save(JournalLine, reversalLines);
      await queryRunner.commitTransaction();
    } catch (err: any) {
      await queryRunner.rollbackTransaction();
      throw new BadRequestException(`Failed to reverse journal: ${err.message}`);
    } finally {
      await queryRunner.release();
    }

    try {
      const postResult = await this.postingService.postJournal(
        savedReversal.id,
        0,
        'system',
      );

      return {
        id: savedReversal.id,
        reference: savedReversal.reference_number,
        voucher_number: savedReversal.voucher_number,
        status: 'posted',
        message: 'Reversing journal created and posted successfully',
        reversed_journal_id: original.id,
        gl_entries_created: postResult?.gl_count || 0,
      };
    } catch (postError: any) {
      throw new BadRequestException(
        `Journal reversed with voucher ID ${savedReversal.voucher_number}, but ledger posting step failed: ${postError.message}`
      );
    }
  }

  /**
   * Resolves the FX conversion breakdown (invoice currency → local currency)
   * for the source document behind this journal, when one exists.
   *
   * PURCHASE_INVOICE → ap_invoice_state (populated by PurchaseSyncService)
   * SALES_INVOICE     → ar_invoice_state
   *
   * Both journal_entries.currency and the journal amounts are already stored
   * in LOCAL currency (see PurchaseSyncService.syncInvoice), so we only need
   * the original foreign-currency figure + rate to reconstruct the formula —
   * we don't recompute the rate, we just surface what was used at posting time.
   */
  private async resolveFxDetails(journal: JournalEntry): Promise<{
    invoiceCurrency: string;
    localCurrency: string;
    fxRate: number;
    foreignAmount: number;
    localAmount: number;
    formula: string;
  } | null> {
    const refType = journal.reference_type;
    const localCurrency = (journal as any).currency || 'BIF';

    try {
      if (refType === 'PURCHASE_INVOICE') {
        const rows = await this.dataSource.query(
          `
          SELECT currency_code, invoice_fx_rate, total_amount
          FROM ap_invoice_state
          WHERE source_invoice_id = ?
          LIMIT 1
          `,
          [journal.reference_id],
        );
        const row = rows?.[0];
        if (!row || row.invoice_fx_rate == null) return null;

        const fxRate = Number(row.invoice_fx_rate);
        const foreignAmount = Number(row.total_amount ?? 0);
        const invoiceCurrency = String(row.currency_code || localCurrency).toUpperCase();
        const localAmount = foreignAmount * fxRate;

        if (invoiceCurrency === localCurrency && fxRate === 1) return null; // nothing to show

        return {
          invoiceCurrency,
          localCurrency,
          fxRate,
          foreignAmount,
          localAmount,
          formula: `${foreignAmount.toLocaleString()} ${invoiceCurrency} × ${fxRate} = ${localAmount.toLocaleString()} ${localCurrency}`,
        };
      }

      if (refType === 'SALES_INVOICE') {
        const rows = await this.dataSource.query(
          `
          SELECT currency_code, exchange_rate, invoice_amount
          FROM ar_invoice_state
          WHERE source_invoice_id = ?
          LIMIT 1
          `,
          [journal.reference_id],
        );
        const row = rows?.[0];
        if (!row || row.exchange_rate == null) return null;

        const fxRate = Number(row.exchange_rate);
        const foreignAmount = Number(row.invoice_amount ?? 0);
        const invoiceCurrency = String(row.currency_code || localCurrency).toUpperCase();
        const localAmount = foreignAmount * fxRate;

        if (invoiceCurrency === localCurrency && fxRate === 1) return null;

        return {
          invoiceCurrency,
          localCurrency,
          fxRate,
          foreignAmount,
          localAmount,
          formula: `${foreignAmount.toLocaleString()} ${invoiceCurrency} × ${fxRate} = ${localAmount.toLocaleString()} ${localCurrency}`,
        };
      }

      return null;
    } catch (err: any) {
      // FX detail is enrichment, not core data — never fail the voucher view over it
      this.logger.warn(
        `FX detail lookup failed for journal ${journal.id}: ${err?.message}`,
      );
      return null;
    }
  }
}