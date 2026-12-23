import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AuditEvent } from '../interfaces/audit-event.interface';
import { AuditProvider } from '../interfaces/audit-provider.interface';
import { AuditFilterDto } from '../dto/audit-filter.dto';

import { AuditModule } from '../enums/audit-module.enum';
import { AuditStatus } from '../enums/audit-status.enum';
import { AuditSourceTable } from '../enums/audit-source-table.enum';

import { AuditQueryUtil } from '../utils/audit-query.util';
import { AuditHelper } from '../utils/audit-helper';
import { AuditDiffUtil } from '../utils/audit-diff.util';

@Injectable()
export class TechnicalAuditProvider implements AuditProvider {
  readonly sourceTables = [AuditSourceTable.AUDIT_LOGS];

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('al.timestamp', filters, conditions, params);
    AuditQueryUtil.search(['al.entity_type', 'al.action'], filters, conditions, params);
    AuditQueryUtil.equals('al.user_id', filters.userId, conditions, params);
    AuditQueryUtil.equals('al.fiscal_period_id', filters.fiscalPeriodId, conditions, params);
    AuditQueryUtil.equals('al.entity_type', filters.entityType, conditions, params);

    if (filters.action) {
      conditions.push('al.action = ?');
      params.push(filters.action);
    }

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT al.id, al.entity_type, al.entity_id, al.action, al.old_value,
              al.new_value, al.user_id, al.fiscal_period_id, al.timestamp
       FROM audit_logs al
       ${where}
       ORDER BY al.timestamp DESC
       LIMIT 5000`,
      params,
    );

    const events = rows
      .map((row: any): AuditEvent => {
        const module = AuditHelper.getModule(row.entity_type);
        const changedFields = AuditDiffUtil.compare(row.old_value, row.new_value);

        return {
          id: `${AuditSourceTable.AUDIT_LOGS}:${row.id}:${row.action}`,
          sourceTable: AuditSourceTable.AUDIT_LOGS,
          sourceId: row.id,
          timestamp: row.timestamp,
          module,
          entityType: row.entity_type,
          entityId: String(row.entity_id),
          action: row.action,
          status: AuditStatus.SUCCESS,
          referenceNumber:
            AuditHelper.extractReferenceNumber(row.old_value, row.new_value) ?? undefined,
          fiscalPeriodId: row.fiscal_period_id ?? undefined,
          userId: row.user_id ?? undefined,
          oldValue: row.old_value ?? null,
          newValue: row.new_value ?? null,
          changedFields,
        };
      })
      // module filter applied here (post-query) since a single audit_logs
      // row can map to any module via AuditHelper — unlike the other
      // providers we can't push this into the WHERE clause up front.
      .filter((event: AuditEvent) => !filters.module || event.module === filters.module);

    return events;
  }

  async getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null> {
    if (sourceTable !== AuditSourceTable.AUDIT_LOGS) {
      return null;
    }

    const [log] = await this.dataSource.query(`SELECT * FROM audit_logs WHERE id = ?`, [
      sourceId,
    ]);

    if (!log) return null;

    return {
      log,
      changedFields: AuditDiffUtil.compare(log.old_value, log.new_value),
    };
  }
}
