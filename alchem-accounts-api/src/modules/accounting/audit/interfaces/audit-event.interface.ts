/**
 * The single normalized shape every provider must emit.
 *
 * `id` is a synthetic composite key: `${sourceTable}:${sourceId}:${action}`.
 * It is NOT a database primary key — a single source row can produce more
 * than one timeline event (e.g. a journal_entries row produces a CREATE
 * event and, once posted, a separate POST event). The composite id is what
 * the frontend passes back to the detail endpoint, and it's what the
 * repository uses as the id in AuditResponseDto / AuditDetailResponseDto.
 */
export interface AuditEvent {
  id: string;

  sourceTable: string;
  sourceId: number;

  timestamp: Date;

  module: string;

  entityType: string;
  entityId: string;

  action: string;
  status: string;

  referenceNumber?: string;

  companyKey?: string | number;

  fiscalPeriodId?: number;

  userId?: number;

  remarks?: string;

  oldValue?: any;

  newValue?: any;

  changedFields?: any[];

  metadata?: Record<string, any>;
}
