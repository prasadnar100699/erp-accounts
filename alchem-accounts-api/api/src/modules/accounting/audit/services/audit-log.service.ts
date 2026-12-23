import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuditLog } from '../entities/audit-log.entity';
import { CreateAuditLogDto } from '../dto/create-audit-log.dto';

/**
 * Writes to `audit_logs` only. This is the technical/config trail that
 * TechnicalAuditProvider later reads back out — it has nothing to do with
 * the business-event providers (GL/AP/AR/etc), which read their own tables
 * live and never write here.
 */
@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly repository: Repository<AuditLog>,
  ) {}

  async log(dto: CreateAuditLogDto): Promise<AuditLog> {
    const entry = this.repository.create({
      entityType: dto.entityType,
      entityId: dto.entityId,
      action: dto.action,
      oldValue: dto.oldValue ?? null,
      newValue: dto.newValue ?? null,
      userId: dto.userId,
      fiscalPeriodId: dto.fiscalPeriodId,
    });

    return this.repository.save(entry);
  }

  async create(dto: CreateAuditLogDto): Promise<AuditLog> {
    return this.log(dto);
  }
}
