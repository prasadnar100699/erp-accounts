// src/modules/accounting/fx/repositories/fx-daily-rate.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { FxDailyRate } from '../entities/fx-daily-rate.entity';

// company_key is NOT NULL on fx_daily_rates but the app has no real
// multi-company concept wired through this module yet — default matches
// the same placeholder company id (1) used elsewhere (e.g. FxRevaluationService).
const DEFAULT_COMPANY_KEY = 1;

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
   * Most recent saved rate strictly before the given date, used to prefill
   * "previous rate" in the daily-rates setup screen.
   */
  async findLatestBeforeDate(currencyCode: string, beforeDate: string): Promise<FxDailyRate | null> {
    return this.repo.findOne({
      where: { currency_code: currencyCode },
      order: { rate_date: 'DESC' },
      // TypeORM QueryBuilder needed for the strict "<" comparison; using
      // the query builder directly here for clarity.
    }).then(async () => {
      const rows = await this.dataSource.query(
        `
        SELECT * FROM fx_daily_rates
        WHERE currency_code = ? AND rate_date < ?
        ORDER BY rate_date DESC
        LIMIT 1
        `,
        [currencyCode, beforeDate],
      );
      return rows[0] ?? null;
    });
  }

  /**
   * MySQL upsert equivalent of Python's
   * INSERT ... ON DUPLICATE KEY UPDATE exchange_rate = VALUES(exchange_rate)
   */
  async upsert(
    rateDate: string,
    currencyCode: string,
    exchangeRate: number,
    companyKey: number = DEFAULT_COMPANY_KEY,
  ): Promise<void> {
    await this.dataSource.query(
      `
      INSERT INTO fx_daily_rates (company_key, rate_date, currency_code, exchange_rate)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
          exchange_rate = VALUES(exchange_rate),
          updated_at = NOW()
      `,
      [companyKey, rateDate, currencyCode, exchangeRate],
    );
  }

  async findActiveCurrencies(): Promise<{ currency_code: string; currency_name: string }[]> {
    const userDb = process.env.USER_DB_NAME?.trim();

    console.log('[FX] USER_DB_NAME:', userDb || 'NOT SET');

    let result: any[] = [];

    // Try master table first
    if (userDb) {
      try {
        result = await this.dataSource.query(`
          SELECT currency_code, currency_name 
          FROM ${userDb}.currency_master 
          WHERE delete_flag = 0 
            AND active_status = 1 
          ORDER BY currency_code
        `);
        console.log(`[FX] Found ${result.length} active currencies from currency_master`);
      } catch (e: any) {
        console.error('[FX] currency_master query failed:', e.message);
      }
    }

    // Fallback: Use currencies that already have rates saved
    if (result.length === 0) {
      console.log('[FX] No active currencies in master → using fallback from fx_daily_rates');
      result = await this.dataSource.query(`
        SELECT DISTINCT 
          currency_code,
          currency_code as currency_name 
        FROM fx_daily_rates 
        ORDER BY currency_code
      `);
      console.log(`[FX] Fallback found ${result.length} currencies`);
    }

    return result;
  }

  async findDistinctCurrenciesForDate(rateDate: string): Promise<{ currency_code: string }[]> {
    return this.dataSource.query(
      `SELECT DISTINCT currency_code FROM fx_daily_rates WHERE rate_date = ?`,
      [rateDate],
    );
  }
}