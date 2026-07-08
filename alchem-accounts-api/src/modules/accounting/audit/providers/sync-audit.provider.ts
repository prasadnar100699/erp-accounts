import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AuditEvent } from '../interfaces/audit-event.interface';
import { AuditProvider } from '../interfaces/audit-provider.interface';
import { AuditFilterDto } from '../dto/audit-filter.dto';

import { AuditModule } from '../enums/audit-module.enum';
import { AuditEntity } from '../enums/audit-entity.enum';
import { AuditAction } from '../enums/audit-action.enum';
import { AuditStatus } from '../enums/audit-status.enum';
import { AuditSourceTable } from '../enums/audit-source-table.enum';

import { AuditQueryUtil } from '../utils/audit-query.util';

@Injectable()
export class SyncAuditProvider implements AuditProvider {
  readonly sourceTables = [AuditSourceTable.ACCOUNTING_SYNC];

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    if (filters.module && filters.module !== AuditModule.SYNC) {
      return [];
    }

    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('s.created_at', filters, conditions, params);
    AuditQueryUtil.search(
      ['s.reference_no', 's.event_code', 's.source_module'],
      filters,
      conditions,
      params,
    );

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT s.id, s.source_module, s.source_id, s.event_code, s.reference_no,
              s.status, s.journal_entry_id, s.error_message, s.created_at
       FROM accounting_sync_log s
       ${where}
       ORDER BY s.created_at DESC
       LIMIT 5000`,
      params,
    );

    return rows.map((row: any): AuditEvent => {
      const { action, status } = this.mapEvent(row.status, row.event_code);

      return {
        id: `${AuditSourceTable.ACCOUNTING_SYNC}:${row.id}:${action}`,
        sourceTable: AuditSourceTable.ACCOUNTING_SYNC,
        sourceId: row.id,
        timestamp: row.created_at,
        module: AuditModule.SYNC,
        entityType: AuditEntity.SYNC_LOG,
        entityId: String(row.source_id ?? row.id),
        action,
        status,
        referenceNumber: row.reference_no ?? undefined,
        remarks: row.error_message || `${row.source_module} → ${row.event_code}`,
        metadata: {
          sourceModule: row.source_module,
          eventCode: row.event_code,
          journalEntryId: row.journal_entry_id,
        },
      };
    });
  }

  private mapEvent(
    status: string,
    eventCode: string,
  ): { action: AuditAction; status: AuditStatus } {
    const normalizedStatus = (status || '').toUpperCase();
    const normalizedEvent = (eventCode || '').toUpperCase();

    if (normalizedStatus.includes('FAIL') || normalizedStatus.includes('ERROR')) {
      return { action: AuditAction.SYNC, status: AuditStatus.FAILED };
    }

    if (normalizedStatus.includes('RETRY') || normalizedEvent.includes('RETRY')) {
      return { action: AuditAction.SYNC, status: AuditStatus.WARNING };
    }

    if (normalizedStatus.includes('PENDING') || normalizedStatus.includes('STARTED')) {
      return { action: AuditAction.SYNC, status: AuditStatus.PENDING };
    }

    return { action: AuditAction.SYNC, status: AuditStatus.SUCCESS };
  }

  async getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null> {
    if (sourceTable !== AuditSourceTable.ACCOUNTING_SYNC) {
      return null;
    }

    const [syncLog] = await this.dataSource.query(
      `SELECT * FROM accounting_sync_log WHERE id = ?`,
      [sourceId],
    );

    return syncLog ? { syncLog } : null;
  }
}
