// src/modules/accounting/company/company.service.ts
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CompanyService {
  private currencyCache: { value: string; expiresAt: number } | null = null;
  private static readonly CURRENCY_TTL_MS = 5 * 60 * 1000;

  constructor(
    @InjectDataSource('users') private readonly userDb: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async getCompanyProfile(companyKey?: number | string) {
    const userDbName = this.configService.get<string>('USER_DB_NAME');
    const normalizedCompanyKey =
      companyKey !== null && companyKey !== undefined && companyKey !== ''
        ? Number(companyKey)
        : null;

    const result = await this.userDb.query(
      `
      SELECT 
        company_key,
        company_name,
        contact_no,
        email,
        address_key,
        reg_no,
        financial_year_start_month,
        default_currency,
        company_logo,
        attach_profile,
        created_dt,
        updated_date,
        nif_no,
        is_grn_approval,
        is_pi_approval,
        is_po_approval,
        is_prn_approval,
        is_rfq_approval,
        is_rfq_rate_approval,
        is_spi_approval,
        is_os_approval,
        is_pp_approval,
        is_plc_approval,
        dn_approval,
        is_pwl_approval,
        si_approval,
        so_approval,
        sspi_approval,
        tender_approval,
        pwl_international_approval,
        sti_approval,
        sta_approval
      FROM ${userDbName}.company_master
      ${normalizedCompanyKey !== null ? 'WHERE company_key = ?' : ''}
      LIMIT 1
      `,
      normalizedCompanyKey !== null ? [normalizedCompanyKey] : [],
    );

    if (!result || result.length === 0) {
      throw new NotFoundException('Company profile not found');
    }

    return result[0];
  }

  async getCompanyKeyForUser(userKey: number): Promise<string | null> {
    const rows = await this.userDb.query(
      `SELECT u.company_key
      FROM users u
      WHERE u.user_key = ?
      LIMIT 1`,
      [userKey],
    );
    return rows?.[0]?.company_key != null ? String(rows[0].company_key) : null;
  }

  async getCompanyKeyForUserIdentity(identity: string): Promise<string | null> {
    const normalizedIdentity = identity.trim();
    if (!normalizedIdentity) return null;

    const rows = await this.userDb.query(
      `SELECT u.company_key
      FROM users u
      WHERE u.username = ? OR u.email_id = ?
      LIMIT 1`,
      [normalizedIdentity, normalizedIdentity],
    );
    return rows?.[0]?.company_key != null ? String(rows[0].company_key) : null;
  }

  /**
   * Returns the company default currency CODE (e.g. "INR", "USD").
   * company_master.default_currency stores currency_key — we resolve it
   * against currency_master.currency_code.
   */
  async getDefaultCurrency(companyKey?: number | string): Promise<string> {
    const useCache =
      companyKey === undefined || companyKey === null || companyKey === '';

    if (useCache && this.currencyCache && this.currencyCache.expiresAt > Date.now()) {
      return this.currencyCache.value;
    }

    const profile = await this.getCompanyProfile(companyKey);
    const raw = profile?.default_currency;

    if (raw === null || raw === undefined || raw === '') {
      const companyRef =
        companyKey !== undefined && companyKey !== null && companyKey !== ''
          ? ` for company_key ${companyKey}`
          : '';
      throw new BadRequestException(
        `Company default_currency is not configured in company_master${companyRef}.`,
      );
    }

    const currencyCode = await this.resolveCurrencyCode(raw);

    if (!currencyCode) {
      throw new BadRequestException(
        `Company default_currency key "${raw}" could not be resolved to a currency code.`,
      );
    }

    if (useCache) {
      this.currencyCache = {
        value: currencyCode,
        expiresAt: Date.now() + CompanyService.CURRENCY_TTL_MS,
      };
    }

    return currencyCode;
  }

  /**
   * Resolve currency_key (or already-a-code) → uppercase currency_code.
   * Looks up alchem_user_service.currency_master (or whatever USER_DB_NAME is).
   */
  private async resolveCurrencyCode(raw: unknown): Promise<string | null> {
    const value = String(raw ?? '').trim();
    if (!value) return null;

    // Already a code (letters only)?
    if (/^[A-Za-z]{3,}$/.test(value)) {
      return value.toUpperCase();
    }

    // Numeric key → lookup
    const key = Number(value);
    if (!Number.isFinite(key) || key <= 0) return null;

    const userDbName = this.configService.get<string>('USER_DB_NAME');
    const rows = await this.userDb.query(
      `
      SELECT currency_code
      FROM ${userDbName}.currency_master
      WHERE currency_key = ?
        AND (delete_flag = 0 OR delete_flag IS NULL)
        AND (active_status = 1 OR active_status IS NULL)
      LIMIT 1
      `,
      [key],
    );

    const code = rows?.[0]?.currency_code;
    return code ? String(code).trim().toUpperCase() : null;
  }

  async getDefaultCurrencyInfo(companyKey?: number | string) {
    const code = await this.getDefaultCurrency(companyKey);
    const userDbName = this.configService.get<string>('USER_DB_NAME');
    const rows = await this.userDb.query(
      `SELECT symbol, decimal_places FROM ${userDbName}.currency_master
      WHERE currency_code = ? AND (delete_flag = 0 OR delete_flag IS NULL) LIMIT 1`,
      [code],
    );
    return {
      currency_code: code,
      symbol: rows?.[0]?.symbol ?? null,
      decimal_places: rows?.[0]?.decimal_places != null ? Number(rows[0].decimal_places) : 2,
    };
  }
}