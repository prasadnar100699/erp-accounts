// src/modules/accounting/general-ledger/repositories/general-ledger.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { GeneralLedgerEntry } from '../../entities/general-ledger-entry.entity';
import { GeneralLedgerQueryDto } from '../dto/general-ledger-query.dto';

@Injectable()
export class GeneralLedgerRepository {
  constructor(
    @InjectRepository(GeneralLedgerEntry)
    private readonly repo: Repository<GeneralLedgerEntry>,
  ) {}

  /**
   * Translates FastAPI /accounts/balances logic
   * Groups and sums up net balance (debit - credit) for given account IDs
   */
  async getBalancesByAccountIds(ids: number[]): Promise<{ accountId: number; balance: number }[]> {
    if (!ids || ids.length === 0) return [];

    const results = await this.repo
      .createQueryBuilder('gl')
      .select('gl.account_id', 'accountId')
      .addSelect('SUM(gl.debit - gl.credit)', 'balance')
      .where('gl.account_id IN (:...ids)', { ids })
      .groupBy('gl.account_id')
      .getRawMany();

    return results.map(row => ({
      accountId: parseInt(row.accountId, 10),
      balance: parseFloat(row.balance || 0),
    }));
  }

  /**
   * Translates FastAPI /coa/flat balance-subquery logic
   * Computes individual balances for all accounts filtered by optional fiscal period
   */
  async getRawBalancesByPeriod(fiscalPeriodId?: number): Promise<{ accountId: number; balance: number }[]> {
    const qb = this.repo
      .createQueryBuilder('gl')
      .select('gl.account_id', 'accountId')
      .addSelect('SUM(gl.debit - gl.credit)', 'balance');

    if (fiscalPeriodId) {
      qb.where('gl.fiscal_period_id = :fiscalPeriodId', { fiscalPeriodId });
    }

    const results = await qb.groupBy('gl.account_id').getRawMany();

    return results.map(row => ({
      accountId: parseInt(row.accountId, 10),
      balance: parseFloat(row.balance || 0),
    }));
  }

  async getOpeningBalance(accountId: number, startDate?: string): Promise<number> {
    if (!startDate) return 0;
    const result = await this.repo
      .createQueryBuilder('gl')
      .select('SUM(gl.debit - gl.credit)', 'balance')
      .where('gl.account_id = :accountId', { accountId })
      .andWhere('DATE(gl.posting_date) < :startDate', { startDate })
      .getRawOne();

    return parseFloat(result?.balance || 0);
  }

  async findLedgerEntries(
    accountId: number,
    query: GeneralLedgerQueryDto,
    startDate?: string,
    endDate?: string,
  ) {
    const qb = this.repo
      .createQueryBuilder('gl')
      .leftJoinAndSelect('gl.journalEntry', 'je')
      .leftJoinAndMapMany('je.lines', 'journal_lines', 'jl', 'jl.journal_id = je.id')
      .leftJoinAndMapOne('jl.account', 'chart_of_accounts', 'jla', 'jla.id = jl.account_id')
      .where('gl.account_id = :accountId', { accountId });

    if (startDate) {
      qb.andWhere('gl.posting_date >= :startDate', { startDate });
    }

    if (endDate) {
      // ✅ Append end-of-day time so 2026-06-25 covers the full day
      // Without this, '2026-06-25' is treated as '2026-06-25 00:00:00'
      // and any entry posted after midnight is silently excluded
      const endOfDay = `${endDate} 23:59:59`;
      qb.andWhere('gl.posting_date <= :endDate', { endDate: endOfDay });
    }

    if (query.fiscal_period_id) {
      qb.andWhere('gl.fiscal_period_id = :fiscalPeriodId', {
        fiscalPeriodId: query.fiscal_period_id,
      });
    }
    if (query.min_amount) {
      qb.andWhere('(gl.debit >= :min OR gl.credit >= :min)', { min: query.min_amount });
    }
    if (query.max_amount) {
      qb.andWhere('(gl.debit <= :max OR gl.credit <= :max)', { max: query.max_amount });
    }
    if (query.voucherTypes && query.voucherTypes.length > 0) {
      qb.andWhere('je.voucher_type IN (:...vTypes)', { vTypes: query.voucherTypes });
    }
    if (query.search) {
      qb.andWhere(
        '(gl.description LIKE :search OR je.voucher_number LIKE :search OR gl.reference_number LIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const totalCount = await qb.getCount();

    const entries = await qb
      .orderBy('gl.posting_date', 'ASC')
      .addOrderBy('gl.id', 'ASC')
      .skip(query.offset || 0)
      .take(query.limit || 100)
      .getMany();

    return { entries, totalCount };
  }
}