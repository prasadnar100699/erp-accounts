// src/modules/accounting/fx/repositories/fx-daily-rate.repository.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface ForexRateRow {
  rate_id: number;
  company_key: number;
  rate_date: string;
  currency_code: string;
  rate_byr: number | null;
  rate_slr: number | null;
  rate_avg: number | null;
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
    @InjectDataSource()
    private readonly accountsDs: DataSource,
  ) {}

  private get userDb(): string {
    const name = process.env.USER_DB_NAME?.trim() ||
      process.env.USER_SERVICE_DB_NAME?.trim() || 'alchem_user_service';
    if (!/^[A-Za-z0-9_]+$/.test(name)) {
      throw new BadRequestException('Invalid USER_DB_NAME configuration');
    }
    return name;
  }

  private assertCompanyKey(companyKey: number): void {
    if (!Number.isSafeInteger(Number(companyKey)) || Number(companyKey) <= 0) {
      throw new BadRequestException('A valid authenticated company is required');
    }
  }

  private normalizeCurrencyCode(code: string): string {
    const normalized = String(code || '').trim().toUpperCase();
    return normalized === 'EURO' ? 'EUR' : normalized;
  }

  async count(companyKey: number): Promise<number> {
    this.assertCompanyKey(companyKey);
    const rows = await this.inventoryDs.query(
      `SELECT COUNT(*) AS cnt
       FROM forex_rate_master
       WHERE company_key = ?
         AND active_status = 1
         AND IFNULL(is_delete, 0) = 0`,
      [companyKey],
    );
    return Number(rows[0]?.cnt ?? 0);
  }

  async findPaginated(skip: number, limit: number, companyKey: number): Promise<ForexRateRow[]> {
    this.assertCompanyKey(companyKey);
    return this.inventoryDs.query(
      `SELECT
         f.forex_rate_key AS rate_id,
         f.company_key,
         DATE(f.forex_rate_date) AS rate_date,
         UPPER(TRIM(cm.currency_code)) AS currency_code,
         f.forex_rate_byr AS rate_byr,
         f.forex_rate_slr AS rate_slr,
         f.forex_rate_avg AS rate_avg,
         f.forex_rate_avg AS exchange_rate,
         f.market_rate,
         f.forex_rate_avg,
         f.forex_rate_date AS created_at,
         f.forex_rate_date AS updated_at
       FROM forex_rate_master f
       INNER JOIN \`${this.userDb}\`.currency_master cm
         ON cm.currency_key = f.currency_key
       WHERE f.company_key = ?
         AND f.active_status = 1
         AND IFNULL(f.is_delete, 0) = 0
       ORDER BY f.forex_rate_date DESC, cm.currency_code ASC
       LIMIT ? OFFSET ?`,
      [companyKey, limit, skip],
    );
  }

  async softDeleteById(rateId: number, companyKey: number): Promise<boolean> {
    this.assertCompanyKey(companyKey);
    const result = await this.inventoryDs.query(
      `UPDATE forex_rate_master
       SET is_delete = 1
       WHERE forex_rate_key = ?
         AND company_key = ?
         AND active_status = 1
         AND IFNULL(is_delete, 0) = 0`,
      [rateId, companyKey],
    );
    const affected = result?.affectedRows ?? result?.affected ??
      (Array.isArray(result) ? result[0]?.affectedRows : 0);
    return Number(affected ?? 0) > 0;
  }

  async findByCurrencyAndDate(currencyCode: string, rateDate: string, companyKey: number) {
    this.assertCompanyKey(companyKey);
    const normalized = this.normalizeCurrencyCode(currencyCode);
    const codes = normalized === 'EUR' ? ['EUR', 'EURO'] : [normalized];
    const rows = await this.inventoryDs.query(
      `SELECT
         DATE(f.forex_rate_date) AS rate_date,
         UPPER(TRIM(cm.currency_code)) AS currency_code,
         f.forex_rate_byr AS rate_byr,
         f.forex_rate_slr AS rate_slr,
         f.forex_rate_avg AS rate_avg,
         f.forex_rate_avg AS exchange_rate
       FROM forex_rate_master f
       INNER JOIN \`${this.userDb}\`.currency_master cm
         ON cm.currency_key = f.currency_key
       WHERE f.company_key = ?
         AND UPPER(TRIM(cm.currency_code)) IN (${codes.map(() => '?').join(',')})
         AND DATE(f.forex_rate_date) = ?
         AND f.active_status = 1
         AND IFNULL(f.is_delete, 0) = 0
         AND f.forex_rate_avg > 0
       ORDER BY f.forex_rate_key DESC
       LIMIT 1`,
      [companyKey, ...codes, rateDate],
    );
    if (!rows[0]) return null;
    return { ...rows[0], currency_code: normalized };
  }

  async findLatestBeforeDate(currencyCode: string, beforeDate: string, companyKey: number) {
    this.assertCompanyKey(companyKey);
    const normalized = this.normalizeCurrencyCode(currencyCode);
    const codes = normalized === 'EUR' ? ['EUR', 'EURO'] : [normalized];
    const rows = await this.inventoryDs.query(
      `SELECT
         DATE(f.forex_rate_date) AS rate_date,
         UPPER(TRIM(cm.currency_code)) AS currency_code,
         f.forex_rate_byr AS rate_byr,
         f.forex_rate_slr AS rate_slr,
         f.forex_rate_avg AS rate_avg,
         f.forex_rate_avg AS exchange_rate
       FROM forex_rate_master f
       INNER JOIN \`${this.userDb}\`.currency_master cm
         ON cm.currency_key = f.currency_key
       WHERE f.company_key = ?
         AND UPPER(TRIM(cm.currency_code)) IN (${codes.map(() => '?').join(',')})
         AND DATE(f.forex_rate_date) < ?
         AND f.active_status = 1
         AND IFNULL(f.is_delete, 0) = 0
         AND f.forex_rate_avg > 0
       ORDER BY f.forex_rate_date DESC, f.forex_rate_key DESC
       LIMIT 1`,
      [companyKey, ...codes, beforeDate],
    );
    return rows[0] ?? null;
  }

  async upsert(
    rateDate: string,
    currencyCode: string,
    rates: {
      rate_byr?: number | null;
      rate_slr?: number | null;
      rate_avg?: number | null;
      rate?: number | null;
    },
    companyKey: number,
  ): Promise<void> {
    this.assertCompanyKey(companyKey);
    const normalized = this.normalizeCurrencyCode(currencyCode);
    if (!normalized) throw new BadRequestException('Currency is required');

    const currencyKey = await this.resolveCurrencyKey(normalized);
    if (currencyKey == null) {
      throw new BadRequestException(`Currency not found in currency_master: ${normalized}`);
    }

    const [prev] = await this.inventoryDs.query(
      `SELECT forex_rate_avg, forex_rate_byr, forex_rate_slr
       FROM forex_rate_master
       WHERE company_key = ? AND currency_key = ? AND DATE(forex_rate_date) = ?
         AND active_status = 1 AND IFNULL(is_delete, 0) = 0
       ORDER BY forex_rate_key DESC LIMIT 1`,
      [companyKey, currencyKey, rateDate],
    );

    const positive = (value: unknown): number | null =>
      value != null && Number.isFinite(Number(value)) && Number(value) > 0
        ? Number(value) : null;

    const byr = positive(rates.rate_byr) ?? positive(rates.rate) ?? positive(prev?.forex_rate_byr);
    const slr = positive(rates.rate_slr) ?? positive(rates.rate) ?? positive(prev?.forex_rate_slr);
    const avg = positive(rates.rate_avg) ?? positive(rates.rate) ?? positive(prev?.forex_rate_avg);
    if (avg == null) {
      throw new BadRequestException(`Average conversion rate (rate_avg) is required for ${normalized}`);
    }

    await this.inventoryDs.transaction(async (manager) => {
      await manager.query(
        `UPDATE forex_rate_master
         SET is_delete = 1
         WHERE company_key = ? AND currency_key = ? AND DATE(forex_rate_date) = ?
           AND IFNULL(is_delete, 0) = 0`,
        [companyKey, currencyKey, rateDate],
      );
      await manager.query(
        `INSERT INTO forex_rate_master
          (active_status, company_key, currency_key,
           market_rate, forex_rate_avg, forex_rate_byr, forex_rate_slr,
           forex_rate_date, is_delete)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [companyKey, currencyKey, avg, avg, byr, slr, rateDate],
      );
    });
  }

  private async resolveCurrencyKey(currencyCode: string): Promise<number | null> {
    const candidates = currencyCode === 'EUR' ? ['EUR', 'EURO'] : [currencyCode];
    for (const code of candidates) {
      const rows = await this.accountsDs.query(
        `SELECT currency_key
         FROM \`${this.userDb}\`.currency_master
         WHERE UPPER(TRIM(currency_code)) = ?
           AND (delete_flag IS NULL OR CAST(delete_flag AS UNSIGNED) = 0)
           AND (active_status IS NULL OR active_status = 1)
         LIMIT 1`,
        [code],
      );
      if (rows[0]?.currency_key != null) return Number(rows[0].currency_key);
    }
    return null;
  }

  async findActiveCurrencies(): Promise<{ currency_code: string; currency_name: string }[]> {
    const result = await this.accountsDs.query(
      `SELECT UPPER(TRIM(currency_code)) AS currency_code,
              TRIM(currency_name) AS currency_name
       FROM \`${this.userDb}\`.currency_master
       WHERE (delete_flag IS NULL OR CAST(delete_flag AS UNSIGNED) = 0)
         AND (active_status IS NULL OR active_status = 1)
       ORDER BY currency_code`,
    );
    const seen = new Set<string>();
    return result.flatMap((row: any) => {
      const code = this.normalizeCurrencyCode(row.currency_code);
      if (!code || seen.has(code)) return [];
      seen.add(code);
      return [{ currency_code: code, currency_name: String(row.currency_name || code).trim() }];
    });
  }

  async findDistinctCurrenciesForDate(rateDate: string, companyKey: number) {
    this.assertCompanyKey(companyKey);
    return this.inventoryDs.query(
      `SELECT DISTINCT UPPER(TRIM(cm.currency_code)) AS currency_code
       FROM forex_rate_master f
       INNER JOIN \`${this.userDb}\`.currency_master cm
         ON cm.currency_key = f.currency_key
       WHERE f.company_key = ?
         AND DATE(f.forex_rate_date) = ?
         AND f.active_status = 1
         AND IFNULL(f.is_delete, 0) = 0
         AND f.forex_rate_avg > 0`,
      [companyKey, rateDate],
    );
  }
}
