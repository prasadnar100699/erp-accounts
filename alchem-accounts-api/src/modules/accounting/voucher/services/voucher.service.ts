// src/modules/accounting/voucher/services/voucher.service.ts
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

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

@Injectable()
export class VoucherService {
  constructor(
    private readonly journalRepository: JournalRepository,
    private readonly voucherNumService: VoucherNumberService,
    private readonly postingService: PostingService,
    private readonly dataSource: DataSource,
  ) {}

  async getJournals(query: VoucherQueryDto) {
    if (query.page) {
      query.offset = (query.page - 1) * (query.limit || 10);
    }

    const { journals, total } = await this.journalRepository.getJournals(query);

    const data = journals.map((j) => {
      const debitTotal = (j.lines || []).reduce(
        (sum, line) => sum + Number(line.debit || 0),
        0,
      );

      const creditTotal = (j.lines || []).reduce(
        (sum, line) => sum + Number(line.credit || 0),
        0,
      );

      const amount = Math.max(debitTotal, creditTotal);
      const isReversal = !!j.reference_number?.startsWith('REV-');
      const isPosted = (j as any).is_posted ?? false;
      
      const status = isReversal
        ? 'reversed'
        : isPosted
        ? 'posted'
        : 'draft';

      let particulars = j.description || '';

      if (!particulars && j.lines?.length) {
        particulars = [
          ...new Set(
            j.lines
              .filter((l) => l.account?.name)
              .map((l) => l.account.name),
          ),
        ].join(', ');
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
        is_system_generated: (j as any).is_system_generated ?? false,
        is_reversal: isReversal,
        status,
        posted_at: (j as any).posted_at,
      };
    });

    return {
      data,
      total,
      limit: query.limit,
      offset: query.offset,
      page: Math.floor((query.offset || 0) / (query.limit || 10)) + 1,
      total_pages: Math.ceil(total / (query.limit || 10)),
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
      (journal as any).reference_id = payload.reference || null;
      (journal as any).fiscal_period_id = payload.fiscal_period_id;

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
    const journal = await this.journalRepository.findOne({
      where: { id },
      relations: {
        lines: {
          account: true,
        },
      },
    });

    if (!journal) {
      throw new NotFoundException(`Journal ${id} not found`);
    }

    return {
      id: journal.id,
      date: journal.date,
      description: journal.description,
      reference_type: journal.reference_type,
      reference_id: journal.reference_id,
      is_posted: journal.is_posted,
      is_system_generated: journal.is_system_generated,
      posted_at: journal.posted_at ? journal.posted_at.toString() : null,
      posted_by: journal.posted_by,
      lines: (journal.lines || []).map((line) => ({
        id: line.id,
        account_id: line.account_id,
        account_code: line.account?.code || null,
        account_name: line.account?.name || null,
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
        description: line.line_description || '',
      })),
    };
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
          new Date(dto.date),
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
          new Date(dto.date),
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
          new Date(dto.date),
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
          'At least two lines are required',
        );
      }

      if (!dto.fiscal_period_id) {
        throw new BadRequestException(
          'Fiscal period is required',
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

      const voucherType =
        'JOURNAL';

      const voucherNumber =
        await this.voucherNumService.generateVoucherNumber(
          voucherType,
          new Date(dto.date),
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

      await queryRunner.commitTransaction();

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
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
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
}