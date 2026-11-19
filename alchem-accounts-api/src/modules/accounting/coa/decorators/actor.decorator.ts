// src/modules/accounting/coa/decorators/actor.decorator.ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuditActor } from '../audit/coa-audit.types';

const str = (v: unknown): string | null =>
  v === undefined || v === null || v === '' ? null : String(v);

/**
 * Builds the audit actor from the authenticated request.
 *
 * ADAPT THIS to your auth setup: it reads `req.user` (set by your JWT/session
 * guard) and tries the usual field names, then falls back to x-user-* headers.
 * If none match, "performed by" is stored as null — fix the field names here.
 */
export const Actor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuditActor => {
    const req = ctx.switchToHttp().getRequest();
    const u = req.user ?? {};
    return {
      id: str(u.id ?? u.userId ?? u.user_id ?? u.sub ?? req.headers?.['x-user-id']),
      name: str(
        u.name ??
          u.fullName ??
          u.full_name ??
          u.username ??
          u.email ??
          req.headers?.['x-user-name'],
      ),
      ip: str(req.ip),
      userAgent: str(req.headers?.['user-agent']),
      source: 'UI',
    };
  },
);
