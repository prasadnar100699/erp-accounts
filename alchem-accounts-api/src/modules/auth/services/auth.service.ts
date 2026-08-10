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

    const [company, currentFiscal] = await Promise.all([
      this.resolveCompany(raw.id),
      this.fiscalPeriodService.getCurrentFiscalPeriod().catch(() => null),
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
}