import { Injectable } from '@nestjs/common';

import { AuditRepository } from '../repositories/audit.repository';

import { AuditFilterDto } from '../dto/audit-filter.dto';
import { ExportAuditDto } from '../dto/export-audit.dto';

@Injectable()
export class AuditExportService {
  constructor(private readonly auditRepository: AuditRepository) {}

  async export(filters: AuditFilterDto, exportDto: ExportAuditDto) {
    const events = await this.auditRepository.findForExport(filters);

    return {
      format: exportDto.format,
      total: events.length,
      data: events,
    };
  }
}
