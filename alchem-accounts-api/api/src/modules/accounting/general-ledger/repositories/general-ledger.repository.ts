// src/modules/accounting/general-ledger/repositories/general-ledger.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GeneralLedgerEntry } from '../../entities/general-ledger-entry.entity';
import { GeneralLedgerQueryDto } from '../dto/general-ledger-query.dto';

@Injectable()
export class GeneralLedgerRepository {
  constructor(
    @InjectRepository(GeneralLedgerEntry)
    private readonly repo: Repository<GeneralLedgerEntry>,
  ) {}

  async getBalancesByAccountIds(
    ids: number[],
  ): Promise<{ accountId: number; balance: number }[]> {
    if (!ids || ids.length === 0) return [];

    const results = await this.repo
      .createQueryBuilder('gl')
      .select('gl.account_id', 'accountId')
      .addSelect('SUM(gl.debit - gl.credit)', 'balance')
      .where('gl.account_id IN (:...ids)', { ids })
      .groupBy('gl.account_id')
      .getRawMany();

    return results.map((row) => ({
      accountId: parseInt(row.accountId, 10),
      balance: parseFloat(row.balance || 0),
    }));
  }

  async getRawBalancesByPeriod(
    fiscalPeriodId?: number,
  ): Promise<{ accountId: number; balance: number }[]> {
    const qb = this.repo
      .createQueryBuilder('gl')
      .select('gl.account_id', 'accountId')
      .addSelect('SUM(gl.debit - gl.credit)', 'balance');

    if (fiscalPeriodId) {
      qb.where('gl.fiscal_period_id = :fiscalPeriodId', { fiscalPeriodId });
    }

    const results = await qb.groupBy('gl.account_id').getRawMany();

    return results.map((row) => ({
      accountId: parseInt(row.accountId, 10),
      balance: parseFloat(row.balance || 0),
    }));
  }

  async getOpeningBalance(
    accountId: number,
    startDate?: string,
  ): Promise<number> {
    if (!startDate) return 0;

    const result = await this.repo
      .createQueryBuilder('gl')
      .select('SUM(gl.debit - gl.credit)', 'balance')
      .where('gl.account_id = :accountId', { accountId })
      .andWhere('DATE(gl.posting_date) < :startDate', { startDate })
      .getRawOne();

    return parseFloat(result?.balance || 0);
  }

  /**
   * Distinct foreign currencies seen for this account within the DATE RANGE
   * only (not the other filters) — this is what powers the "Currency" filter
   * dropdown in the Open Ledger dialog / filter bar, and must not shrink to
   * zero options just because the user has already picked a voucher type.
   */
  async getDistinctCurrencies(
    accountId: number,
    startDate?: string,
    endDate?: string,
  ): Promise<string[]> {
    const qb = this.repo
      .createQueryBuilder('gl')
      .select('DISTINCT gl.foreign_currency', 'currency')
      .where('gl.account_id = :accountId', { accountId })
      .andWhere('gl.foreign_currency IS NOT NULL');

    if (startDate) qb.andWhere('gl.posting_date >= :startDate', { startDate });
    if (endDate) {
      const endOfDay = `${endDate} 23:59:59`;
      qb.andWhere('gl.posting_date <= :endDate', { endDate: endOfDay });
    }

    const rows = await qb.getRawMany();
    return rows.map((r) => r.currency).filter(Boolean).sort();
  }

  private applyCommonFilters(
    qb: ReturnType<Repository<GeneralLedgerEntry>['createQueryBuilder']>,
    query: GeneralLedgerQueryDto,
    startDate?: string,
    endDate?: string,
  ) {
    if (startDate) {
      qb.andWhere('gl.posting_date >= :startDate', { startDate });
    }

    if (endDate) {
      const endOfDay = `${endDate} 23:59:59`;
      qb.andWhere('gl.posting_date <= :endDate', { endDate: endOfDay });
    }

    if (query.fiscal_period_id) {
      qb.andWhere('gl.fiscal_period_id = :fiscalPeriodId', {
        fiscalPeriodId: query.fiscal_period_id,
      });
    }

    if (query.min_amount != null) {
      qb.andWhere('(gl.debit >= :min OR gl.credit >= :min)', {
        min: query.min_amount,
      });
    }

    if (query.max_amount != null) {
      qb.andWhere('(gl.debit <= :max OR gl.credit <= :max)', {
        max: query.max_amount,
      });
    }

    if (query.voucherTypes && query.voucherTypes.length > 0) {
      qb.andWhere('je.voucher_type IN (:...vTypes)', {
        vTypes: query.voucherTypes,
      });
    }

    if (query.voucher_no_from) {
      qb.andWhere('je.voucher_number >= :vFrom', { vFrom: query.voucher_no_from });
    }
    if (query.voucher_no_to) {
      qb.andWhere('je.voucher_number <= :vTo', { vTo: query.voucher_no_to });
    }

    if (query.search) {
      qb.andWhere(
        '(gl.description LIKE :search OR je.voucher_number LIKE :search OR gl.reference_number LIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    if (query.narration) {
      qb.andWhere(
        '(gl.description LIKE :narration OR je.description LIKE :narration)',
        { narration: `%${query.narration}%` },
      );
    }

    // Invoice/reference number is stored on the GL source reference. Include
    // journal description as a fallback for older postings where the source
    // document number was copied into the journal narration.
    if (query.invoice) {
      qb.andWhere(
        '(gl.reference_number LIKE :invoice OR gl.description LIKE :invoice OR je.description LIKE :invoice)',
        { invoice: `%${query.invoice}%` },
      );
    }

    // ── Currency / forex ────────────────────────────────────────────────
    if (query.currency) {
      qb.andWhere('gl.foreign_currency = :currency', { currency: query.currency });
    }
    if (query.foreign_only) {
      qb.andWhere('gl.foreign_currency IS NOT NULL');
    }

    // ── Debit-only / Credit-only (Tally style) ──────────────────────────
    if (query.entry_side === 'DEBIT') {
      qb.andWhere('gl.debit > 0');
    } else if (query.entry_side === 'CREDIT') {
      qb.andWhere('gl.credit > 0');
    }

    if (query.exclude_zero) {
      qb.andWhere('(gl.debit > 0 OR gl.credit > 0)');
    }

    return qb;
  }

  async findLedgerEntries(
    accountId: number,
    query: GeneralLedgerQueryDto,
    startDate?: string,
    endDate?: string,
    fetchAll = false,
  ) {
    const baseQb = () => {
      const qb = this.repo
        .createQueryBuilder('gl')
        .leftJoinAndSelect('gl.journalEntry', 'je')
        .leftJoinAndMapMany(
          'je.lines',
          'journal_lines',
          'jl',
          'jl.journal_id = je.id',
        )
        .leftJoinAndMapOne(
          'jl.account',
          'chart_of_accounts',
          'jla',
          'jla.id = jl.account_id',
        )
        .where('gl.account_id = :accountId', { accountId });

      return this.applyCommonFilters(qb, query, startDate, endDate);
    };

    // Count against the FULL filtered set (used for UI "N transactions").
    const totalCount = await baseQb().getCount();

    // Running balance must be computed over the entire filtered,
    // chronologically-ordered set — so we always fetch it in full here
    // and let the service slice it for display if `limit` is smaller.
    // (limit acts as a hard safety cap, not a page size.)
    let entriesQuery = baseQb()
      // Always calculate running balances in chronological order. The service
      // reverses the completed rows for DESC display without corrupting balances.
      .orderBy('gl.posting_date', 'ASC')
      .addOrderBy('gl.id', 'ASC');

    // Interactive ledger view is capped for responsiveness. Print/export must
    // use the complete filtered result, not the current UI safety limit.
    if (!fetchAll) entriesQuery = entriesQuery.take(query.limit || 5000);
    const entries = await entriesQuery.getMany();

    return { entries, totalCount };
  }
}
