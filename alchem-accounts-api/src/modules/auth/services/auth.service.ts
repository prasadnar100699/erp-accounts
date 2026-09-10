import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UserServiceClient } from '../clients/user-service.client';
import { FiscalPeriodService } from '../../accounting/fiscal-period/services/fiscal-period.service';
import { LoginDto } from '../dto/login.dto';
import { JwtResponseDto } from '../dto/jwt-response.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly userServiceClient: UserServiceClient,
    @InjectDataSource('users') private readonly userDb: DataSource,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  async signin(dto: LoginDto): Promise<JwtResponseDto> {
    const raw = await this.userServiceClient.signin(
      dto.username,
      dto.password,
      dto.otp ?? 0,
    );

    const [company, currentFiscal, userDetails] = await Promise.all([
      this.resolveCompany(raw.id),
      this.fiscalPeriodService.getCurrentFiscalPeriod().catch(() => null),
      this.getUserProfile(raw.id).catch(() => null),
    ]);

    return {
      accessToken: raw.accessToken || raw.token,
      tokenType: raw.tokenType || raw.type || 'Bearer',
      id: raw.id,
      username: raw.username,
      email: raw.email,
      roles: raw.roles || [],
      expiresIn: raw.expiresIn,
      company,
      fiscal: currentFiscal
        ? {
            fiscal_period_id: currentFiscal.id,
            fiscal_year: String(currentFiscal.year),
          }
        : null,
      fullName: userDetails?.fullName ?? null,
      department: userDetails?.department ?? null,
    };
  }

  private async resolveCompany(userKey: number) {
    if (!userKey) return null;

    const rows = await this.userDb.query(
      `SELECT u.company_key, c.company_name, c.default_currency
       FROM users u
       JOIN company_master c ON c.company_key = u.company_key
       WHERE u.user_key = ?
       LIMIT 1`,
      [userKey],
    );

    if (!rows || rows.length === 0) return null;

    return {
      company_key: String(rows[0].company_key),
      company_name: rows[0].company_name,
      default_currency: rows[0].default_currency,
    };
  }

  /**
   * Public: resolves a user's display name + department by user_key.
   * Called both internally by signin() above, and directly via the
   * GET /auth/user-profile/:userId endpoint for external login flows
   * (e.g. the Angular app's real login hits a different microservice,
   * so it calls this endpoint as a follow-up step).
   */
  async getUserProfile(userKey: number) {
    if (!userKey) return null;

    const rows = await this.userDb.query(
      `SELECT
         u.first_name,
         u.middle_name,
         u.last_name,
         d.department_key,
         d.department_name
       FROM users u
       LEFT JOIN user_company_details ucd ON ucd.user_key = u.user_key
       LEFT JOIN department_master d ON d.department_key = ucd.department_key
       WHERE u.user_key = ?
       LIMIT 1`,
      [userKey],
    );

    if (!rows || rows.length === 0) return null;

    const fullName = [rows[0].first_name, rows[0].middle_name, rows[0].last_name]
      .filter(Boolean)
      .join(' ');

    return {
      fullName,
      department: rows[0].department_key
        ? {
            department_key: rows[0].department_key,
            department_name: rows[0].department_name,
          }
        : null,
    };
  }
}