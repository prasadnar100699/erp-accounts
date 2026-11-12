// src/common/guards/jwt.guard.ts
//
// Global JWT guard. Verifies signature, expiry, (optional) issuer on every
// request except routes marked @Public(). Register once via APP_GUARD.
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import type { Request } from 'express';

import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthenticatedUser } from '../../modules/auth/interfaces/current-user.interface';

const HMAC_ALGS: jwt.Algorithm[] = ['HS256', 'HS384', 'HS512'];
const ASYM_ALGS: jwt.Algorithm[] = [
  'RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512', 'PS256', 'PS384', 'PS512',
];

@Injectable()
export class JwtAuthGuard implements CanActivate, OnModuleInit {
  private readonly logger = new Logger(JwtAuthGuard.name);

  private verifyKey!: jwt.Secret;
  private algorithms!: jwt.Algorithm[];
  private issuer?: string;
  private clockToleranceSec = 5;
  private requireExp = true;

  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  /** Fail fast at boot: never start with a missing / unsafe JWT config. */
  onModuleInit(): void {
    const publicKey = this.config.get<string>('JWT_PUBLIC_KEY')?.replace(/\\n/g, '\n');
    const secret = this.config.get<string>('JWT_SECRET');
    const encoding = (this.config.get<string>('JWT_SECRET_ENCODING') ?? 'utf8').toLowerCase();

    const configured = (this.config.get<string>('JWT_ALGORITHMS') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean) as jwt.Algorithm[];

    if (publicKey) {
      this.verifyKey = publicKey;
      this.algorithms = configured.length ? configured : ['RS256'];
      const bad = this.algorithms.filter((a) => !ASYM_ALGS.includes(a));
      if (bad.length) {
        throw new Error(`JWT_PUBLIC_KEY is set but JWT_ALGORITHMS has non-asymmetric: ${bad.join(',')}`);
      }
    } else if (secret) {
      this.verifyKey = encoding === 'base64' ? Buffer.from(secret, 'base64') : secret;
      this.algorithms = configured.length ? configured : ['HS256'];
      const bad = this.algorithms.filter((a) => !HMAC_ALGS.includes(a));
      if (bad.length) {
        throw new Error(`JWT_SECRET is set but JWT_ALGORITHMS has non-HMAC: ${bad.join(',')}`);
      }
      if (Buffer.byteLength(secret) < 32) {
        this.logger.warn('JWT_SECRET is shorter than 32 bytes – use a strong secret in production.');
      }
    } else {
      throw new Error('Set JWT_SECRET (HMAC) or JWT_PUBLIC_KEY (RSA/EC) to verify access tokens.');
    }

    this.issuer = this.config.get<string>('JWT_ISSUER')?.trim() || undefined;
    this.clockToleranceSec = Number(this.config.get('JWT_CLOCK_TOLERANCE_SECONDS') ?? 5);
    this.requireExp = (this.config.get<string>('JWT_REQUIRE_EXP') ?? 'true') !== 'false';

    this.logger.log(
      `JWT verification ready (alg=${this.algorithms.join(',')}, issuer=${this.issuer ?? 'any'}, requireExp=${this.requireExp})`,
    );
  }

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractToken(req);
    if (!token) {
      throw this.unauthorized('TOKEN_MISSING', 'Authentication required.');
    }

    let payload: jwt.JwtPayload;
    try {
      const decoded = jwt.verify(token, this.verifyKey, {
        algorithms: this.algorithms,
        issuer: this.issuer,
        clockTolerance: this.clockToleranceSec,
      });
      if (typeof decoded === 'string') throw new Error('Unexpected string payload');
      payload = decoded;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw this.unauthorized('TOKEN_EXPIRED', 'Session expired. Please sign in again.');
      }
      if (err instanceof jwt.NotBeforeError) {
        throw this.unauthorized('TOKEN_NOT_ACTIVE', 'Token is not active yet.');
      }
      throw this.unauthorized('TOKEN_INVALID', 'Invalid authentication token.');
    }

    if (this.requireExp && typeof payload.exp !== 'number') {
      throw this.unauthorized('TOKEN_INVALID', 'Token has no expiry.');
    }

    req.user = this.toUser(payload);
    return true;
  }

  private extractToken(req: Request): string | null {
    const header = req.headers['authorization'];
    if (!header || typeof header !== 'string') return null;
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    return match ? match[1].trim() : null;
  }

  /**
   * Maps token claims to request.user.
   * Adjust the claim names here if your user-service uses different ones.
   */
  private toUser(p: jwt.JwtPayload): AuthenticatedUser {
    const isPositiveNumericId = (candidate: unknown) => {
      if (candidate == null) return false;
      const numericCandidate = Number(candidate);
      return Number.isFinite(numericCandidate) && numericCandidate > 0;
    };
    const explicitUserKey = [
      p['user_key'],
      p['userKey'],
    ].find(isPositiveNumericId);
    const rawId = [
      p['id'],
      p['userId'],
      p['user_id'],
      p.sub,
    ].find(isPositiveNumericId);
    const normalizedId = explicitUserKey ?? rawId;

    const rawRoles = p['roles'] ?? p['authorities'] ?? [];
    const roles = (Array.isArray(rawRoles) ? rawRoles : [rawRoles])
      .map((r: any) => (typeof r === 'string' ? r : r?.authority ?? r?.name))
      .filter((r: unknown): r is string => typeof r === 'string' && r.length > 0);

    return {
      id: normalizedId == null ? null : Number(normalizedId),
      user_key: explicitUserKey == null ? null : Number(explicitUserKey),
      username: (p['username'] as string) ?? (typeof p.sub === 'string' ? p.sub : null),
      email: (p['email'] as string) ?? null,
      roles,
      issuedAt: p.iat ?? null,
      expiresAt: p.exp ?? 0,
    };
  }

  private unauthorized(code: string, message: string): UnauthorizedException {
    // `detail` is included because the frontend reads `data.detail`.
    return new UnauthorizedException({ statusCode: 401, code, message, detail: message });
  }
}