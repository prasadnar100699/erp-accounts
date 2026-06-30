// src/modules/accounting/posting/repositories/accounting-event-mapping.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';

@Injectable()
export class AccountingEventMappingRepository {
  constructor(
    @InjectRepository(AccountingEventMappingLine)
    private readonly repository: Repository<AccountingEventMappingLine>,
  ) {}

  /**
   * Retrieves all active mapping lines tied to an accounting event code.
   * Executes an optimized multi-table join against events and chart of accounts.
   * Eagerly loads matching static/control accounts while preserving dynamic placeholders.
   */
  async getMappings(eventCode: string): Promise<AccountingEventMappingLine[]> {
    return this.repository
      .createQueryBuilder('mappingLine')
      .innerJoin('mappingLine.accountingEvent', 'accountingEvent')
      .leftJoinAndSelect('mappingLine.chartOfAccount', 'chartOfAccount')
      .where('accountingEvent.eventCode = :eventCode', { eventCode })
      .andWhere('accountingEvent.isActive = 1')
      .andWhere('mappingLine.isActive = 1')
      .orderBy('mappingLine.sequence', 'ASC')
      .getMany();
  }

  /**
   * Resolves mapping lines grouped under a known event primary key.
   * Ensures execution consistency by ordering matching lines strictly by sequence.
   */
  async getOrderedMappings(eventId: number): Promise<AccountingEventMappingLine[]> {
    return this.repository.find({
      where: {
        eventId,
        isActive: 1,
      },
      order: {
        sequence: 'ASC',
      },
    });
  }

  /**
   * Fetches target DEBIT transaction lines configured for a specific accounting event.
   */
  async getDebitMappings(eventId: number): Promise<AccountingEventMappingLine[]> {
    return this.repository.find({
      where: {
        eventId,
        entryType: 'DEBIT',
        isActive: 1,
      },
      order: {
        sequence: 'ASC',
      },
    });
  }

  /**
   * Fetches target CREDIT transaction lines configured for a specific accounting event.
   */
  async getCreditMappings(eventId: number): Promise<AccountingEventMappingLine[]> {
    return this.repository.find({
      where: {
        eventId,
        entryType: 'CREDIT',
        isActive: 1,
      },
      order: {
        sequence: 'ASC',
      },
    });
  }
}