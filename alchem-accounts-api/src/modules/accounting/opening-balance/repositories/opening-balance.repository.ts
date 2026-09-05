// src/modules/accounting/opening-balance/repositories/opening-balance.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryRunner, Repository } from 'typeorm';

import { GeneralLedgerEntry } from '../../entities/general-ledger-entry.entity';
import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { OpeningBalanceRowResultDto } from '../dto/opening-balance-row.dto';
import { ImportOpeningBalanceOptionsDto, VoucherNumberMode } from '../dto/import-opening-balance.dto';

const OPENING_BALANCE_REFERENCE_TYPE = 'OPENING_BALANCE';
const OPENING_BALANCE_VOUCHER_TYPE = 'OPENING_BALANCE';

@Injectable()
export class OpeningBalanceRepository {
  constructor(
    @InjectRepository(GeneralLedgerEntry)
    private readonly glRepo: Repository<GeneralLedgerEntry>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async hasExistingOpeningBalance(accountId: number): Promise<boolean> {
    const existing = await this.glRepo.findOne({
      where: {
        account_id: accountId,
        reference_type: OPENING_BALANCE_REFERENCE_TYPE,
      },
    });
    return !!existing;
  }

  /**
   * Creates a single "Opening Balance" journal voucher covering every valid
   * row from the import, then posts it straight to the general ledger.
   * Runs in one transaction — either every account gets its opening balance
   * or none do.
   *
   * NOTE: voucher numbering here is self-contained (OB-<year>-<seq>) so this
   * file works standalone. If VoucherNumberService already owns a shared
   * sequence/prefix convention for other voucher types, swap the call in
   * `resolveVoucherNumber` for that service instead, so numbering stays
   * consistent across the whole app.
   */
  async postBatch(
    validRows: OpeningBalanceRowResultDto[],
    options: ImportOpeningBalanceOptionsDto,
  ): Promise<{ journalId: number; voucherNumber: string }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      if (options.overwriteExisting) {
        for (const row of validRows) {
          if (row.accountId) {
            await this.reverseExistingOpeningBalance(row.accountId, queryRunner);
          }
        }
      }

      const voucherNumber = await this.resolveVoucherNumber(queryRunner, options);

      const journal = queryRunner.manager.create(JournalEntry, {
        date: options.asOfDate,
        description: options.narration || 'Opening balance import',
        reference_type: OPENING_BALANCE_REFERENCE_TYPE,
        reference_number: voucherNumber,
        voucher_type: OPENING_BALANCE_VOUCHER_TYPE,
        voucher_number: voucherNumber,
        is_posted: true,
        is_system_generated: true,
        posted_at: new Date(),
        fiscal_period_id: options.fiscalPeriodId ?? null,
        exchange_rate: 1,
      });
      const savedJournal = await queryRunner.manager.save(JournalEntry, journal);

      for (const row of validRows) {
        const postingDate = row.asOfDate || options.asOfDate;
        const narration = row.narration || options.narration || 'Opening balance';

        const line = queryRunner.manager.create(JournalLine, {
          journal_id: savedJournal.id,
          account_id: row.accountId,
          debit: row.debit || 0,
          credit: row.credit || 0,
          fiscal_period_id: options.fiscalPeriodId ?? null,
          line_description: narration,
        });
        await queryRunner.manager.save(JournalLine, line);

        const glEntry = queryRunner.manager.create(GeneralLedgerEntry, {
          account_id: row.accountId,
          debit: row.debit || 0,
          credit: row.credit || 0,
          posting_date: postingDate,
          fiscal_period_id: options.fiscalPeriodId ?? null,
          journal_entry_id: savedJournal.id,
          reference_type: OPENING_BALANCE_REFERENCE_TYPE,
          reference_number: row.referenceNumber || voucherNumber,
          description: narration,
          currency: row.currency || 'INR',
          exchange_rate: row.exchangeRate ?? 1,
          foreign_currency: row.currency && row.currency !== 'INR' ? row.currency : null,
          foreign_amount: row.foreignAmount ?? null,
        });
        await queryRunner.manager.save(GeneralLedgerEntry, glEntry);
      }

      await queryRunner.commitTransaction();
      return { journalId: savedJournal.id, voucherNumber };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async reverseExistingOpeningBalance(
    accountId: number,
    queryRunner: QueryRunner,
  ): Promise<void> {
    // Opening balance rows carry no dependent postings by definition, so a
    // hard delete of the old physical row is safe here — this is a re-import
    // of the *starting* position, not a correction of a trading transaction.
    await queryRunner.manager.delete(GeneralLedgerEntry, {
      account_id: accountId,
      reference_type: OPENING_BALANCE_REFERENCE_TYPE,
    });
  }

  private async resolveVoucherNumber(
    queryRunner: QueryRunner,
    options: ImportOpeningBalanceOptionsDto,
  ): Promise<string> {
    if (options.voucherNumberMode === VoucherNumberMode.CUSTOM && options.voucherNumber) {
      const clash = await queryRunner.manager.findOne(JournalEntry, {
        where: { voucher_number: options.voucherNumber },
      });
      if (clash) {
        throw new Error(`Voucher number "${options.voucherNumber}" already exists.`);
      }
      return options.voucherNumber;
    }

    const year = new Date(options.asOfDate).getFullYear();
    const prefix = `OB-${year}-`;

    const last = await queryRunner.manager
      .createQueryBuilder(JournalEntry, 'je')
      .where('je.voucher_number LIKE :prefix', { prefix: `${prefix}%` })
      .orderBy('je.voucher_number', 'DESC')
      .getOne();

    let nextSeq = 1;
    if (last?.voucher_number) {
      const parts = last.voucher_number.split('-');
      const seq = parseInt(parts[parts.length - 1], 10);
      if (!Number.isNaN(seq)) nextSeq = seq + 1;
    }

    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }
}