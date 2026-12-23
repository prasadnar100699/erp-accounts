import { AuditEvent } from './audit-event.interface';
import { AuditFilterDto } from '../dto/audit-filter.dto';

export interface AuditProvider {
  /**
   * Read this provider's own tables, apply whatever of `filters` is
   * relevant to those tables, and return normalized AuditEvents.
   *
   * A provider must NOT paginate, sort globally, or merge with other
   * providers — that's AuditRepository's job. It should, however, apply
   * date range / search / module-mismatch short-circuiting itself so it
   * doesn't do unnecessary work.
   */
  getEvents(filters: AuditFilterDto): Promise<AuditEvent[]>;

  /**
   * Identifies which sourceTable values this provider owns, so the
   * repository/detail-service can route a detail lookup to the right
   * provider without every provider needing a giant switch statement.
   */
  readonly sourceTables: string[];

  /**
   * Load the full detail payload for a single event, given the source
   * table + source row id encoded in AuditEvent.id. Returns null if this
   * provider doesn't own that sourceTable.
   */
  getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null>;
}
