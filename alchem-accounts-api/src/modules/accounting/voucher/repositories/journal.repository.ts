// src/modules/accounting/voucher/repositories/journal.repository.ts
import { Injectable } from '@nestjs/common';
import { Repository, DataSource } from 'typeorm';
import { JournalEntry } from '../../entities/journal-entry.entity'; // Verify path
import { VoucherQueryDto } from '../dto/voucher-query.dto';

@Injectable()
export class JournalRepository extends Repository<JournalEntry> {
  constructor(private dataSource: DataSource) {
    super(JournalEntry, dataSource.createEntityManager());
  }

  async getJournals(query: VoucherQueryDto) {
    const qb = this.createQueryBuilder('journal')
      .leftJoinAndSelect('journal.lines', 'lines')
      .leftJoinAndSelect('lines.account', 'account')
      .orderBy('journal.id', 'DESC');

    // Fiscal Period Filter - Critical Fix
    if (query.fiscal_period_id) {
      qb.andWhere('journal.fiscal_period_id = :fiscalPeriodId', {
        fiscalPeriodId: query.fiscal_period_id,
      });
    }

    const normalizedStatus = (query.status || '').toLowerCase();
    const isPostedValue =
      query.is_posted !== undefined
        ? query.is_posted
        : normalizedStatus === 'posted'
          ? true
          : normalizedStatus === 'draft'
            ? false
            : undefined;

    if (isPostedValue !== undefined) {
      qb.andWhere('journal.is_posted = :isPosted', {
        isPosted: isPostedValue,
      });
    }

    if (query.voucher_type) {
      qb.andWhere('journal.voucher_type = :voucherType', {
        voucherType: query.voucher_type.toUpperCase(),
      });
    }

    if (query.source) {
      qb.andWhere('journal.reference_type = :source', { 
        source: query.source 
      });
    }

    if (query.search) {
      qb.andWhere(
        `(journal.voucher_number LIKE :search 
          OR journal.reference_number LIKE :search 
          OR journal.description LIKE :search)`,
        { search: `%${query.search}%` },
      );
    }

    if (query.from_date) {
      qb.andWhere('journal.date >= :fromDate', { fromDate: query.from_date });
    }

    if (query.to_date) {
      qb.andWhere('journal.date <= :toDate', { toDate: query.to_date });
    }

    const total = await qb.getCount();

    const journals = await qb
      .skip(query.offset || 0)
      .take(query.limit || 20)
      .getMany();

    return { journals, total };
  }
}