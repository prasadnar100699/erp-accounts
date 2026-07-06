// src/modules/accounting/fx/repositories/fx-daily-rate.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { FxDailyRate } from '../entities/fx-daily-rate.entity';

@Injectable()
export class FxDailyRateRepository {
  constructor(
    @InjectRepository(FxDailyRate)
    private readonly repo: Repository<FxDailyRate>,

    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async count(): Promise<number> {
    return this.repo.count();
  }

  async findPaginated(skip: number, limit: number): Promise<FxDailyRate[]> {
    return this.repo.find({
      order: { rate_date: 'DESC', currency_code: 'ASC' },
      skip,
      take: limit,
    });
  }

  async findByCurrencyAndDate(currencyCode: string, rateDate: string): Promise<FxDailyRate | null> {
    return this.repo.findOne({ where: { currency_code: currencyCode, rate_date: rateDate } });
  }

  /**
   * MySQL upsert equivalent of Python's
   * INSERT ... ON DUPLICATE KEY UPDATE exchange_rate = VALUES(exchange_rate)
   */
  async upsert(rateDate: string, currencyCode: string, exchangeRate: number): Promise<void> {
    await this.dataSource.query(
      `
      INSERT INTO fx_daily_rates (rate_date, currency_code, exchange_rate)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE
          exchange_rate = VALUES(exchange_rate),
          updated_at = NOW()
      `,
      [rateDate, currencyCode, exchangeRate],
    );
  }

  async findActiveCurrencies(): Promise<{ currency_code: string; currency_name: string }[]> {
    const userDb = process.env.USER_DB_NAME;
    return this.dataSource.query(
      `
      SELECT currency_code, currency_name
      FROM ${userDb}.currency_master
      WHERE delete_flag = 0
      AND active_status = 1
      ORDER BY currency_code
      `,
    );
  }

  async findDistinctCurrenciesForDate(rateDate: string): Promise<{ currency_code: string }[]> {
    return this.dataSource.query(
      `SELECT DISTINCT currency_code FROM fx_daily_rates WHERE rate_date = ?`,
      [rateDate],
    );
  }
}