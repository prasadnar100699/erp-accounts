import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

import { AUDIT_METADATA_KEY, AuditMetadata } from '../decorators/audit.decorator';
import { AuditLogService } from '../services/audit-log.service';

/**
 * Still only responsible for the `audit_logs` technical trail (used by
 * TechnicalAuditProvider). Business events (postings, payments, receipts,
 * etc.) are read live from their own tables by the other providers and are
 * NOT written here — that would duplicate data and defeat the point of
 * reading from the tables that are already the source of truth.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditLogService: AuditLogService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const metadata = this.reflector.get<AuditMetadata>(
      AUDIT_METADATA_KEY,
      context.getHandler(),
    );

    if (!metadata) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest();

    return next.handle().pipe(
      tap((result) => {
        const entityId = result?.id ?? request.params?.id;

        if (!entityId) {
          return;
        }

        this.auditLogService
          .log({
            entityType: metadata.entity,
            entityId: Number(entityId),
            action: metadata.action,
            userId: request.user?.id,
            oldValue: request.auditOldValue ?? null,
            newValue: request.body ?? null,
          })
          .catch(() => {
            // Audit logging must never break the primary request.
          });
      }),
    );
  }
}
