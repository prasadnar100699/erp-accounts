// src/modules/accounting/fx/repositories/fx-daily-rate.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const DEFAULT_COMPANY_KEY = 1;

@Injectable()
export class FxDailyRateRepository {
  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,

    // accounts DS still used for cross-DB currency_master (user DB)
    @InjectDataSource()
    private readonly accountsDs: DataSource,
  ) {}

  private get userDb(): string {
    return (
      process.env.USER_DB_NAME?.trim() ||
      process.env.USER_SERVICE_DB_NAME?.trim() ||
      'alchem_user_service'
    );
  }

  private get inventoryDb(): string {
    return process.env.INVENTORY_DB_NAME?.trim() || 'alchem_user_inventory';
  }

  /** Prefer market_rate, then avg */
  private pickRate(row: any): number | null {
    if (row?.market_rate != null && Number(row.market_rate) > 0) {
      return Number(row.market_rate);
    }
    if (row?.forex_rate_avg != null && Number(row.forex_rate_avg) > 0) {
      return Number(row.forex_rate_avg);
    }
    return null;
  }

  async count(): Promise<number> {
    const rows = await this.inventoryDs.query(
      `
      SELECT COUNT(*) AS cnt
      FROM forex_rate_master
      WHERE IFNULL(is_delete, 0) = 0
      `,
    );
    return Number(rows[0]?.cnt ?? 0);
  }

  async findPaginated(skip: number, limit: number): Promise<any[]> {
    const rows = await this.inventoryDs.query(
      `
      SELECT
        f.forex_rate_key AS rate_id,
        f.company_key,
        DATE(f.forex_rate_date) AS rate_date,
        cm.currency_code,
        COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate,
        f.forex_rate_date AS created_at,
        f.forex_rate_date AS updated_at
      FROM forex_rate_master f
      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      WHERE IFNULL(f.is_delete, 0) = 0
      ORDER BY f.forex_rate_date DESC, cm.currency_code ASC
      LIMIT ? OFFSET ?
      `,
      [limit, skip],
    );
    return rows;
  }

  async findByCurrencyAndDate(
    currencyCode: string,
    rateDate: string,
  ): Promise<{ exchange_rate: number; rate_date: string; currency_code: string } | null> {
    const rows = await this.inventoryDs.query(
      `
      SELECT
        DATE(f.forex_rate_date) AS rate_date,
        cm.currency_code,
        COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) = ?
        AND IFNULL(f.is_delete, 0) = 0
      ORDER BY f.forex_rate_key DESC
      LIMIT 1
      `,
      [currencyCode.toUpperCase().trim(), rateDate],
    );
    return rows[0] ?? null;
  }

  async findLatestBeforeDate(
    currencyCode: string,
    beforeDate: string,
  ): Promise<{ exchange_rate: number } | null> {
    const rows = await this.inventoryDs.query(
      `
      SELECT COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) < ?
        AND IFNULL(f.is_delete, 0) = 0
        AND COALESCE(f.market_rate, f.forex_rate_avg) IS NOT NULL
      ORDER BY f.forex_rate_date DESC
      LIMIT 1
      `,
      [currencyCode.toUpperCase().trim(), beforeDate],
    );
    return rows[0] ?? null;
  }

  /**
   * Upsert by (company_key, currency_key, DATE(forex_rate_date)).
   * Soft-deletes any prior row for that day, then inserts.
   * (No unique key guaranteed on the table, so we soft-delete + insert.)
   */
  async upsert(
    rateDate: string,
    currencyCode: string,
    exchangeRate: number,
    companyKey: number = DEFAULT_COMPANY_KEY,
  ): Promise<void> {
    const currencyKey = await this.resolveCurrencyKey(currencyCode);
    if (currencyKey == null) {
      throw new Error(`Currency not found in currency_master: ${currencyCode}`);
    }

    // Soft-delete existing rows for same company + currency + date
    await this.inventoryDs.query(
      `
      UPDATE forex_rate_master
      SET is_delete = 1
      WHERE company_key = ?
        AND currency_key = ?
        AND DATE(forex_rate_date) = ?
        AND IFNULL(is_delete, 0) = 0
      `,
      [companyKey, currencyKey, rateDate],
    );

    await this.inventoryDs.query(
      `
      INSERT INTO forex_rate_master
        (active_status, company_key, currency_key, market_rate, forex_rate_avg,
         forex_rate_date, is_delete)
      VALUES (1, ?, ?, ?, ?, ?, 0)
      `,
      [companyKey, currencyKey, exchangeRate, exchangeRate, rateDate],
    );
  }

  private async resolveCurrencyKey(currencyCode: string): Promise<number | null> {
    const rows = await this.accountsDs.query(
      `
      SELECT currency_key
      FROM \`${this.userDb}\`.currency_master
      WHERE UPPER(TRIM(currency_code)) = ?
        AND CAST(IFNULL(delete_flag, 0) AS UNSIGNED) = 0
      LIMIT 1
      `,
      [currencyCode.toUpperCase().trim()],
    );
    return rows[0]?.currency_key != null ? Number(rows[0].currency_key) : null;
  }

  async findActiveCurrencies(): Promise<{ currency_code: string; currency_name: string }[]> {
    let result: any[] = [];

    try {
      result = await this.accountsDs.query(
        `
        SELECT currency_code, currency_name
        FROM \`${this.userDb}\`.currency_master
        WHERE CAST(IFNULL(delete_flag, 0) AS UNSIGNED) = 0
          AND IFNULL(active_status, 1) = 1
        ORDER BY currency_code
        `,
      );
    } catch (e: any) {
      console.error('[FX] currency_master query failed:', e.message);
    }

    if (result.length === 0) {
      // Fallback: distinct currencies that already have rates in forex_rate_master
      result = await this.inventoryDs.query(
        `
        SELECT DISTINCT
          cm.currency_code,
          COALESCE(cm.currency_name, cm.currency_code) AS currency_name
        FROM forex_rate_master f
        INNER JOIN \`${this.userDb}\`.currency_master cm
          ON cm.currency_key = f.currency_key
        WHERE IFNULL(f.is_delete, 0) = 0
        ORDER BY cm.currency_code
        `,
      );
    }

    return result;
  }

  async findDistinctCurrenciesForDate(
    rateDate: string,
  ): Promise<{ currency_code: string }[]> {
    return this.inventoryDs.query(
      `
      SELECT DISTINCT cm.currency_code
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      WHERE DATE(f.forex_rate_date) = ?
        AND IFNULL(f.is_delete, 0) = 0
        AND COALESCE(f.market_rate, f.forex_rate_avg) IS NOT NULL
      `,
      [rateDate],
    );
  }
}