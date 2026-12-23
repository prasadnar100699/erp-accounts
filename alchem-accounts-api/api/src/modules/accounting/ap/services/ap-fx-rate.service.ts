// src/modules/accounting/ap/services/ap-fx-rate.service.ts
//
// Single source of truth for "which FX rate does AP use?".
// AP (supplier / buyer side) uses forex_rate_byr FIRST.
// market_rate / forex_rate_avg are only a fallback when no BYR rate exists.
// Used by: invoice details popup, voucher creation, payment completion.

import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CompanyService } from '../../company/company.service';

export interface ResolvedApRate {
  /** Foreign -> local conversion rate */
  rate: number;
  /** Date of the forex_rate_master row that was actually used (YYYY-MM-DD) */
  rate_date: string;
  /** Date that was requested (YYYY-MM-DD) */
  requested_date: string;
  /** LOCAL = same currency (1.0), EXACT = row on requested date, EARLIER = nearest earlier row */
  source: 'LOCAL' | 'EXACT' | 'EARLIER';
  /** Which column supplied the value */
  column: 'forex_rate_byr' | 'market_rate' | 'forex_rate_avg' | 'LOCAL';
}

@Injectable()
export class ApFxRateService {
  private readonly logger = new Logger(ApFxRateService.name);

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,

    private readonly companyService: CompanyService,
  ) {}

  private get userDb(): string {
    return (
      process.env.USER_DB_NAME?.trim() ||
      process.env.USER_SERVICE_DB_NAME?.trim() ||
      'alchem_user_service'
    );
  }

  /** Company local/base currency (e.g. BIF). */
  async resolveLocalCurrency(): Promise<string> {
    try {
      const profile = await this.companyService.getCompanyProfile();
      const code = profile?.default_currency;
      if (code && String(code).trim()) {
        return String(code).trim().toUpperCase();
      }
    } catch (e) {
      this.logger.warn(`Could not load company default_currency: ${(e as any)?.message}`);
    }
    return 'BIF';
  }

  /**
   * Normalises a Date | string to YYYY-MM-DD without the UTC shift that
   * toISOString() causes (e.g. 2026-10-19 00:00 IST -> 2026-10-18).
   *  - 'YYYY-MM-DD...' strings are used as-is (date part only)
   *  - Date objects use LOCAL calendar components
   */
  toDateString(input: Date | string | null | undefined): string {
    if (input == null || input === '') {
      return this.toDateString(new Date());
    }
    if (typeof input === 'string') {
      const m = input.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[1]}-${m[2]}-${m[3]}`;
      return this.toDateString(new Date(input));
    }
    const y = input.getFullYear();
    const mo = String(input.getMonth() + 1).padStart(2, '0');
    const d = String(input.getDate()).padStart(2, '0');
    return `${y}-${mo}-${d}`;
  }

  private normalizeCurrency(code: string): string {
    const c = (code || '').trim().toUpperCase();
    return c === 'EURO' ? 'EUR' : c;
  }

  /**
   * Resolve the AP rate for a currency on a date.
   * Priority of column : forex_rate_byr -> market_rate -> forex_rate_avg
   * Priority of row    : exact date -> nearest earlier date
   * Returns null when no usable rate exists.
   */
  async resolveApRate(
    currencyCode: string,
    rateDate: Date | string | null | undefined,
    localCurrency?: string,
  ): Promise<ResolvedApRate | null> {
    const local = (localCurrency ?? (await this.resolveLocalCurrency())).toUpperCase();
    const code = this.normalizeCurrency(currencyCode || local);
    const dateStr = this.toDateString(rateDate);

    if (code === local) {
      return {
        rate: 1,
        rate_date: dateStr,
        requested_date: dateStr,
        source: 'LOCAL',
        column: 'LOCAL',
      };
    }

    const codes = code === 'EUR' ? ['EUR', 'EURO'] : [code];

    const rows = await this.inventoryDs.query(
      `
      SELECT
        DATE_FORMAT(f.forex_rate_date, '%Y-%m-%d') AS rate_date,
        NULLIF(f.forex_rate_byr, 0)  AS byr,
        NULLIF(f.market_rate, 0)     AS market,
        NULLIF(f.forex_rate_avg, 0)  AS avg_rate
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
       AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE UPPER(TRIM(cm.currency_code)) IN (${codes.map(() => '?').join(',')})
        AND DATE(f.forex_rate_date) <= DATE(?)
        AND IFNULL(f.is_delete, 0) = 0
        AND IFNULL(f.active_status, 1) = 1
        AND COALESCE(NULLIF(f.forex_rate_byr, 0), NULLIF(f.market_rate, 0), NULLIF(f.forex_rate_avg, 0)) IS NOT NULL
      ORDER BY f.forex_rate_date DESC, f.forex_rate_key DESC
      LIMIT 1
      `,
      [...codes, dateStr],
    );

    const row = rows?.[0];
    if (!row) return null;

    let rate: number;
    let column: ResolvedApRate['column'];
    if (row.byr != null && Number(row.byr) > 0) {
      rate = Number(row.byr);
      column = 'forex_rate_byr';
    } else if (row.market != null && Number(row.market) > 0) {
      rate = Number(row.market);
      column = 'market_rate';
    } else {
      rate = Number(row.avg_rate);
      column = 'forex_rate_avg';
    }

    if (!(rate > 0)) return null;

    return {
      rate,
      rate_date: row.rate_date,
      requested_date: dateStr,
      source: row.rate_date === dateStr ? 'EXACT' : 'EARLIER',
      column,
    };
  }

  /** Convenience: just the number (or null). */
  async resolveApRateValue(
    currencyCode: string,
    rateDate: Date | string | null | undefined,
    localCurrency?: string,
  ): Promise<number | null> {
    const resolved = await this.resolveApRate(currencyCode, rateDate, localCurrency);
    return resolved?.rate ?? null;
  }
}