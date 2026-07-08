import { Injectable, NotFoundException } from '@nestjs/common';

import { AuditRepository } from '../repositories/audit.repository';
import { AuditFilterDto } from '../dto/audit-filter.dto';
import { ExportAuditDto } from '../dto/export-audit.dto';

import { AuditSummaryService } from './audit-summary.service';
import { AuditExportService } from './audit-export.service';

import { AuditResponseDto } from '../dto/audit-response.dto';
import { AuditDetailResponseDto } from '../dto/audit-detail-response.dto';
import { AuditEvent } from '../interfaces/audit-event.interface';

@Injectable()
export class AuditService {
  constructor(
    private readonly auditRepository: AuditRepository,
    private readonly auditSummaryService: AuditSummaryService,
    private readonly auditExportService: AuditExportService,
  ) {}

  async findAll(filters: AuditFilterDto) {
    const result = await this.auditRepository.findAll(filters);

    return {
      success: true,
      page: filters.page,
      limit: filters.limit,
      total: result.total,
      data: result.rows.map((event) => this.toResponseDto(event)),
    };
  }

  /**
   * `id` here is the composite key emitted by a provider
   * (`sourceTable:sourceId:action`), not a raw numeric primary key —
   * a single business-table row can appear as more than one timeline
   * entry, so a numeric id alone can no longer identify one uniquely.
   */
  async findOne(id: string): Promise<AuditDetailResponseDto> {
    const detail = await this.auditRepository.findDetail(id);

    if (!detail) {
      throw new NotFoundException('Audit event not found');
    }

    return this.toDetailResponseDto(id, detail);
  }

  async getSummary() {
    return this.auditSummaryService.getSummary();
  }

  async export(filters: AuditFilterDto, exportDto: ExportAuditDto) {
    return this.auditExportService.export(filters, exportDto);
  }

  private toResponseDto(event: AuditEvent): AuditResponseDto {
    return {
      id: event.id,
      timestamp: event.timestamp,
      userId: event.userId,
      module: event.module,
      entityType: event.entityType,
      entityId: event.entityId,
      referenceNumber: event.referenceNumber ?? null,
      action: event.action,
      status: event.status,
      company: event.companyKey ?? null,
      fiscalPeriodId: event.fiscalPeriodId ?? null,
      remarks: event.remarks ?? null,
    };
  }

  private toDetailResponseDto(id: string, detail: Record<string, any>): AuditDetailResponseDto {
    // The detail payload's shape depends on which provider produced it
    // (see each provider's getDetail()). We surface it as `raw` so the
    // frontend's Detail Drawer can render per-sourceTable without the
    // backend needing a giant switch statement for every field combo.
    const [sourceTable] = id.split(':');

    return {
      id,
      timestamp: detail.timestamp ?? detail.log?.timestamp ?? new Date(),
      module: detail.module ?? '',
      entityType: sourceTable,
      entityId: String(detail.id ?? ''),
      action: detail.action ?? '',
      status: detail.status ?? '',
      oldValue: detail.log?.old_value ?? detail.journal?.old_value ?? null,
      newValue: detail.log?.new_value ?? detail.journal?.new_value ?? null,
      changedFields: detail.changedFields ?? [],
      raw: detail,
    };
  }
}
