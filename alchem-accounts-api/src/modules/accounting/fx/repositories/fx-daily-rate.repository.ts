// src/modules/accounting/fx/repositories/fx-daily-rate.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const DEFAULT_COMPANY_KEY = 1;

export interface ForexRateRow {
  rate_id: number;
  company_key: number;
  rate_date: string;
  currency_code: string;
  /** AP / supplier rate (forex_rate_byr) */
  rate_byr: number | null;
  /** AR / client rate (forex_rate_slr) */
  rate_slr: number | null;
  /** Prefer market_rate, else avg — kept for live/suggested fallbacks */
  exchange_rate: number | null;
  market_rate: number | null;
  forex_rate_avg: number | null;
  created_at: Date | string | null;
  updated_at: Date | string | null;
}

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

  /**
   * Pick a single "display" rate for legacy callers.
   * Prefer market_rate → avg → byr → slr.
   */
  private pickRate(row: any): number | null {
    if (row?.market_rate != null && Number(row.market_rate) > 0) {
      return Number(row.market_rate);
    }
    if (row?.forex_rate_avg != null && Number(row.forex_rate_avg) > 0) {
      return Number(row.forex_rate_avg);
    }
    if (row?.forex_rate_byr != null && Number(row.forex_rate_byr) > 0) {
      return Number(row.forex_rate_byr);
    }
    if (row?.forex_rate_slr != null && Number(row.forex_rate_slr) > 0) {
      return Number(row.forex_rate_slr);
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

  async findPaginated(skip: number, limit: number): Promise<ForexRateRow[]> {
    const rows = await this.inventoryDs.query(
      `
      SELECT
        f.forex_rate_key AS rate_id,
        f.company_key,
        DATE(f.forex_rate_date) AS rate_date,
        cm.currency_code,
        f.forex_rate_byr AS rate_byr,
        f.forex_rate_slr AS rate_slr,
        COALESCE(f.market_rate, f.forex_rate_avg, f.forex_rate_byr, f.forex_rate_slr) AS exchange_rate,
        f.market_rate,
        f.forex_rate_avg,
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

  async softDeleteById(rateId: number, companyKey: number): Promise<boolean> {
    const result = await this.inventoryDs.query(
      `
      UPDATE forex_rate_master
      SET is_delete = 1
      WHERE forex_rate_key = ?
        AND company_key = ?
        AND IFNULL(is_delete, 0) = 0
      `,
      [rateId, companyKey],
    );

    const affected =
      result?.affectedRows ??
      result?.affected ??
      (Array.isArray(result) ? result[0]?.affectedRows : 0);

    return Number(affected ?? 0) > 0;
  }

  /**
   * Find rate for a currency on a specific date.
   * Returns both BYR (AP) and SLR (AR) rates.
   */
  async findByCurrencyAndDate(
    currencyCode: string,
    rateDate: string,
  ): Promise<{
    exchange_rate: number | null;
    rate_byr: number | null;
    rate_slr: number | null;
    rate_date: string;
    currency_code: string;
  } | null> {
    const normalized = this.normalizeCurrencyCode(currencyCode);
    // Match EUR and legacy EURO rows
    const codes = normalized === 'EUR' ? ['EUR', 'EURO'] : [normalized];

    const rows = await this.inventoryDs.query(
      `
      SELECT
        DATE(f.forex_rate_date) AS rate_date,
        UPPER(TRIM(cm.currency_code)) AS currency_code,
        f.forex_rate_byr AS rate_byr,
        f.forex_rate_slr AS rate_slr,
        COALESCE(f.market_rate, f.forex_rate_avg, f.forex_rate_byr, f.forex_rate_slr) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      WHERE UPPER(TRIM(cm.currency_code)) IN (${codes.map(() => '?').join(',')})
        AND DATE(f.forex_rate_date) = ?
        AND IFNULL(f.is_delete, 0) = 0
      ORDER BY f.forex_rate_key DESC
      LIMIT 1
      `,
      [...codes, rateDate],
    );
    if (!rows[0]) return null;
    return {
      ...rows[0],
      currency_code: normalized,
    };
  }

  /**
   * Latest rate before a date. Prefer BYR for AP contexts; caller can choose.
   */
  async findLatestBeforeDate(
    currencyCode: string,
    beforeDate: string,
  ): Promise<{
    rate_date: string;
    currency_code: string;
    exchange_rate: number | null;
    rate_byr: number | null;
    rate_slr: number | null;
  } | null> {
    const normalized = this.normalizeCurrencyCode(currencyCode);
    const codes = normalized === 'EUR' ? ['EUR', 'EURO'] : [normalized];

    const rows = await this.inventoryDs.query(
      `
      SELECT
        DATE(f.forex_rate_date) AS rate_date,
        UPPER(TRIM(cm.currency_code)) AS currency_code,
        f.forex_rate_byr AS rate_byr,
        f.forex_rate_slr AS rate_slr,
        COALESCE(f.market_rate, f.forex_rate_avg, f.forex_rate_byr, f.forex_rate_slr) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      WHERE UPPER(TRIM(cm.currency_code)) IN (${codes.map(() => '?').join(',')})
        AND DATE(f.forex_rate_date) < ?
        AND IFNULL(f.is_delete, 0) = 0
        AND COALESCE(f.market_rate, f.forex_rate_avg, f.forex_rate_byr, f.forex_rate_slr) IS NOT NULL
      ORDER BY f.forex_rate_date DESC
      LIMIT 1
      `,
      [...codes, beforeDate],
    );
    return rows[0] ?? null;
  }

  /**
   * Upsert by (company_key, currency_key, DATE(forex_rate_date)).
   * Soft-deletes any prior row for that day, then inserts.
   * Supports separate BYR (AP/supplier) and SLR (AR/client) rates.
   */
  async upsert(
    rateDate: string,
    currencyCode: string,
    rates: {
      rate_byr?: number | null;
      rate_slr?: number | null;
      /** Applied to both when specific rates omitted */
      rate?: number | null;
    },
    companyKey: number = DEFAULT_COMPANY_KEY,
  ): Promise<void> {
    const currencyKey = await this.resolveCurrencyKey(currencyCode);
    if (currencyKey == null) {
      throw new Error(`Currency not found in currency_master: ${currencyCode}`);
    }

    // Resolve effective values: explicit byr/slr take priority; fall back to shared `rate`
    const byr =
      rates.rate_byr != null && Number(rates.rate_byr) > 0
        ? Number(rates.rate_byr)
        : rates.rate != null && Number(rates.rate) > 0
          ? Number(rates.rate)
          : null;

    const slr =
      rates.rate_slr != null && Number(rates.rate_slr) > 0
        ? Number(rates.rate_slr)
        : rates.rate != null && Number(rates.rate) > 0
          ? Number(rates.rate)
          : null;

    // market_rate / avg: use average of available sides, or the single side
    let marketRate: number | null = null;
    if (byr != null && slr != null) {
      marketRate = (byr + slr) / 2;
    } else if (byr != null) {
      marketRate = byr;
    } else if (slr != null) {
      marketRate = slr;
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
        (active_status, company_key, currency_key,
         market_rate, forex_rate_avg, forex_rate_byr, forex_rate_slr,
         forex_rate_date, is_delete)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, 0)
      `,
      [companyKey, currencyKey, marketRate, marketRate, byr, slr, rateDate],
    );
  }

  /**
   * Normalize aliases so UI / live API / forex_rate_master all use the same codes.
   * currency_master stores EUR — older data sometimes used EURO.
   */
  private normalizeCurrencyCode(code: string): string {
    const c = (code || '').trim().toUpperCase();
    if (c === 'EURO') return 'EUR';
    return c;
  }

  private async resolveCurrencyKey(currencyCode: string): Promise<number | null> {
    const normalized = this.normalizeCurrencyCode(currencyCode);
    // Try exact normalized code first, then common aliases
    const candidates =
      normalized === 'EUR' ? ['EUR', 'EURO'] : [normalized];

    for (const code of candidates) {
      const rows = await this.accountsDs.query(
        `
        SELECT currency_key
        FROM \`${this.userDb}\`.currency_master
        WHERE UPPER(TRIM(currency_code)) = ?
          AND (
            delete_flag IS NULL
            OR CAST(delete_flag AS UNSIGNED) = 0
            OR delete_flag = 0
          )
        LIMIT 1
        `,
        [code],
      );
      if (rows[0]?.currency_key != null) {
        return Number(rows[0].currency_key);
      }
    }
    return null;
  }

  async findActiveCurrencies(): Promise<{ currency_code: string; currency_name: string }[]> {
    let result: any[] = [];

    try {
      // Primary source of truth: alchem_user_service.currency_master
      // Codes must match master: BIF, CNY, EUR, INR, USD (not "EURO")
      result = await this.accountsDs.query(
        `
        SELECT
          UPPER(TRIM(currency_code)) AS currency_code,
          TRIM(currency_name) AS currency_name
        FROM \`${this.userDb}\`.currency_master
        WHERE (
            delete_flag IS NULL
            OR CAST(delete_flag AS UNSIGNED) = 0
            OR delete_flag = 0
          )
          AND (active_status IS NULL OR active_status = 1)
        ORDER BY currency_code
        `,
      );
    } catch (e: any) {
      console.error('[FX] currency_master query failed:', e.message);
    }

    if (result.length === 0) {
      // Fallback: distinct currencies that already have rates in forex_rate_master
      try {
        result = await this.inventoryDs.query(
          `
          SELECT DISTINCT
            UPPER(TRIM(cm.currency_code)) AS currency_code,
            COALESCE(TRIM(cm.currency_name), UPPER(TRIM(cm.currency_code))) AS currency_name
          FROM forex_rate_master f
          INNER JOIN \`${this.userDb}\`.currency_master cm
            ON cm.currency_key = f.currency_key
          WHERE IFNULL(f.is_delete, 0) = 0
          ORDER BY currency_code
          `,
        );
      } catch (e: any) {
        console.error('[FX] forex_rate_master currency fallback failed:', e.message);
      }
    }

    // Normalize aliases + de-dupe (EURO → EUR)
    const seen = new Set<string>();
    const normalized: { currency_code: string; currency_name: string }[] = [];
    for (const row of result) {
      const code = this.normalizeCurrencyCode(row.currency_code);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      normalized.push({
        currency_code: code,
        currency_name: (row.currency_name || code).trim(),
      });
    }

    return normalized;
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
        AND COALESCE(f.market_rate, f.forex_rate_avg, f.forex_rate_byr, f.forex_rate_slr) IS NOT NULL
      `,
      [rateDate],
    );
  }
}
