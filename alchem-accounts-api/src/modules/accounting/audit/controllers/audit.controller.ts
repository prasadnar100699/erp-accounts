import { Controller, Get, Param, Query } from '@nestjs/common';

import { AuditService } from '../services/audit.service';

import { AuditFilterDto } from '../dto/audit-filter.dto';
import { ExportAuditDto } from '../dto/export-audit.dto';

@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  async findAll(@Query() filters: AuditFilterDto) {
    return this.auditService.findAll(filters);
  }

  @Get('summary')
  async getSummary() {
    return this.auditService.getSummary();
  }

  @Get('export')
  async exportAudit(@Query() filters: AuditFilterDto, @Query() exportDto: ExportAuditDto) {
    return this.auditService.export(filters, exportDto);
  }

  /**
   * `id` is the composite key returned in each timeline row
   * (`sourceTable:sourceId:action`), e.g. `journal_entries:4821:POST`.
   * It is NOT a numeric audit_logs primary key anymore, since a single
   * timeline row can now come from any of the seven source tables.
   */
  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.auditService.findOne(id);
  }
}
