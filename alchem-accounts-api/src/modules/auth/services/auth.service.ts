import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as jwt from 'jsonwebtoken';
import { UserServiceClient } from '../clients/user-service.client';
import { FiscalPeriodService } from '../../accounting/fiscal-period/services/fiscal-period.service';
import { LoginDto } from '../dto/login.dto';
import { JwtResponseDto } from '../dto/jwt-response.dto';

const HMAC_ALGORITHMS: jwt.Algorithm[] = ['HS256', 'HS384', 'HS512'];
const ASYMMETRIC_ALGORITHMS: jwt.Algorithm[] = [
  'RS256',
  'RS384',
  'RS512',
  'ES256',
  'ES384',
  'ES512',
  'PS256',
  'PS384',
  'PS512',
];

@Injectable()
export class AuthService {
  constructor(
    private readonly userServiceClient: UserServiceClient,
    @InjectDataSource('users') private readonly userDb: DataSource,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly config: ConfigService,
  ) {}

  async signin(dto: LoginDto): Promise<JwtResponseDto> {
    const raw = await this.userServiceClient.signin(
      dto.username,
      dto.password,
      dto.otp ?? 0,
    );

    const userKey = Number(raw.user_key ?? raw.userKey ?? raw.id);
    if (!Number.isSafeInteger(userKey) || userKey <= 0) {
      throw new InternalServerErrorException(
        'Authentication service did not return a valid user ID.',
      );
    }

    const [company, currentFiscal, userDetails] = await Promise.all([
      this.resolveCompany(userKey),
      this.fiscalPeriodService.getCurrentFiscalPeriod().catch(() => null),
      this.getUserProfile(userKey).catch(() => null),
    ]);
    const expiresIn = this.resolveTokenLifetimeSeconds(raw.expiresIn);
    const accessToken = this.signAccessToken(
      {
        id: userKey,
        user_key: userKey,
        username: raw.username ?? dto.username,
        email: raw.email ?? null,
        roles: raw.roles || [],
      },
      expiresIn,
    );

    return {
      accessToken,
      tokenType: 'Bearer',
      id: userKey,
      username: raw.username ?? dto.username,
      email: raw.email ?? '',
      roles: raw.roles || [],
      expiresIn,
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

  private resolveTokenLifetimeSeconds(upstreamLifetime?: unknown): number {
    const configuredLifetime =
      upstreamLifetime ?? this.config.get<string>('JWT_EXPIRES_IN') ?? '1d';
    if (
      typeof configuredLifetime === 'number' &&
      Number.isFinite(configuredLifetime) &&
      configuredLifetime > 0
    ) {
      return Math.floor(configuredLifetime);
    }

    const match = /^(\d+)\s*(s|m|h|d)?$/i.exec(String(configuredLifetime).trim());
    if (!match) {
      throw new InternalServerErrorException(
        'JWT_EXPIRES_IN must be a positive number of seconds or a duration such as 1h or 1d.',
      );
    }

    const amount = Number(match[1]);
    const unit = (match[2] || 's').toLowerCase();
    const multipliers: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };
    const lifetimeSeconds = amount * multipliers[unit];
    if (!Number.isSafeInteger(lifetimeSeconds) || lifetimeSeconds <= 0) {
      throw new InternalServerErrorException('JWT_EXPIRES_IN is outside the supported range.');
    }
    return lifetimeSeconds;
  }

  private signAccessToken(
    payload: {
      id: number;
      user_key: number;
      username: string;
      email: string | null;
      roles: unknown;
    },
    expiresIn: number,
  ): string {
    const configuredAlgorithms = (this.config.get<string>('JWT_ALGORITHMS') ?? '')
      .split(',')
      .map((algorithm) => algorithm.trim())
      .filter(Boolean) as jwt.Algorithm[];
    const publicKey = this.config
      .get<string>('JWT_PUBLIC_KEY')
      ?.replace(/\\n/g, '\n');
    let secret: jwt.Secret;
    let algorithm: jwt.Algorithm;

    if (publicKey) {
      const privateKey = this.config
        .get<string>('JWT_PRIVATE_KEY')
        ?.replace(/\\n/g, '\n');
      algorithm = configuredAlgorithms[0] ?? 'RS256';
      if (!privateKey || !ASYMMETRIC_ALGORITHMS.includes(algorithm)) {
        throw new InternalServerErrorException(
          'A matching JWT_PRIVATE_KEY and asymmetric JWT_ALGORITHMS are required to issue API tokens.',
        );
      }
      secret = privateKey;
    } else {
      const configuredSecret = this.config.get<string>('JWT_SECRET');
      algorithm = configuredAlgorithms[0] ?? 'HS256';
      if (!configuredSecret || !HMAC_ALGORITHMS.includes(algorithm)) {
        throw new InternalServerErrorException(
          'JWT_SECRET and a compatible HMAC JWT_ALGORITHMS setting are required to issue API tokens.',
        );
      }
      secret =
        (this.config.get<string>('JWT_SECRET_ENCODING') ?? 'utf8').toLowerCase() ===
        'base64'
          ? Buffer.from(configuredSecret, 'base64')
          : configuredSecret;
    }

    const issuer = this.config.get<string>('JWT_ISSUER')?.trim();
    return jwt.sign(payload, secret, {
      algorithm,
      expiresIn,
      ...(issuer ? { issuer } : {}),
    });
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