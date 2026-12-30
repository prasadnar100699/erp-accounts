// src/modules/accounting/fx/repositories/fx-rate-history.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { FxRateHistory } from '../entities/fx-rate-history.entity';

@Injectable()
export class FxRateHistoryRepository {
  constructor(
    @InjectRepository(FxRateHistory)
    private readonly repo: Repository<FxRateHistory>,
  ) {}

  /**
   * Plain (non-transactional) insert — used from add_rate()'s INVOICE/PAYMENT
   * branches which don't currently run inside a QueryRunner transaction,
   * matching the Python original's behaviour (single db.commit() at the end).
   */
  async record(entry: {
    company_key: number;
    source_type: string;
    source_invoice_id: number | null;
    currency_code: string;
    rate_type: string;
    old_rate: number | null;
    new_rate: number;
    changed_by?: number | null;
    change_reason?: string | null;
  }): Promise<void> {
    const record = this.repo.create(entry);
    await this.repo.save(record);
  }

  async recordWithRunner(
    queryRunner: QueryRunner,
    entry: {
      company_key: number;
      source_type: string;
      source_invoice_id: number | null;
      currency_code: string;
      rate_type: string;
      old_rate: number | null;
      new_rate: number;
      changed_by?: number | null;
      change_reason?: string | null;
    },
  ): Promise<void> {
    const record = queryRunner.manager.create(FxRateHistory, entry);
    await queryRunner.manager.save(FxRateHistory, record);
  }
}
