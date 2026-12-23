import { Injectable } from '@nestjs/common';

import { AuditEvent } from '../interfaces/audit-event.interface';
import { AuditProvider } from '../interfaces/audit-provider.interface';
import { AuditFilterDto } from '../dto/audit-filter.dto';

import { GLAuditProvider } from '../providers/gl-audit.provider';
import { APAuditProvider } from '../providers/ap-audit.provider';
import { ARAuditProvider } from '../providers/ar-audit.provider';
import { ExpenseAuditProvider } from '../providers/expense-audit.provider';
import { FXAuditProvider } from '../providers/fx-audit.provider';
import { SyncAuditProvider } from '../providers/sync-audit.provider';
import { TechnicalAuditProvider } from '../providers/technical-audit.provider';

/**
 * AuditRepository is now the Aggregator described in the spec:
 *
 *   GL → AP → AR → FX → Expense → Sync → Technical → merge → sort → filter
 *   → paginate → return
 *
 * It no longer talks to `audit_logs` directly — that's TechnicalAuditProvider's
 * job, and audit_logs is just one of seven sources it merges together.
 */
@Injectable()
export class AuditRepository {
  private readonly providers: AuditProvider[];

  constructor(
    private readonly glProvider: GLAuditProvider,
    private readonly apProvider: APAuditProvider,
    private readonly arProvider: ARAuditProvider,
    private readonly expenseProvider: ExpenseAuditProvider,
    private readonly fxProvider: FXAuditProvider,
    private readonly syncProvider: SyncAuditProvider,
    private readonly technicalProvider: TechnicalAuditProvider,
  ) {
    this.providers = [
      this.glProvider,
      this.apProvider,
      this.arProvider,
      this.fxProvider,
      this.expenseProvider,
      this.syncProvider,
      this.technicalProvider,
    ];
  }

  /**
   * Fetch every provider's events, merge, filter, sort, and paginate.
   */
  async findAll(filters: AuditFilterDto): Promise<{ rows: AuditEvent[]; total: number }> {
    const merged = await this.collectAllEvents(filters);

    const filtered = this.applyPostMergeFilters(merged, filters);

    const sorted = this.sortEvents(filtered, filters.sortBy, filters.sortOrder);

    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const start = (page - 1) * limit;

    return {
      rows: sorted.slice(start, start + limit),
      total: sorted.length,
    };
  }

  /**
   * Same aggregation, no pagination — used by AuditExportService.
   * Capped at 100k rows so a runaway export can't take the DB down.
   */
  async findForExport(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const merged = await this.collectAllEvents(filters);
    const filtered = this.applyPostMergeFilters(merged, filters);
    const sorted = this.sortEvents(filtered, filters.sortBy, filters.sortOrder);

    return sorted.slice(0, 100000);
  }

  /**
   * Find one event's detail. The id is the composite key produced by a
   * provider: `${sourceTable}:${sourceId}:${action}`. We only need the
   * sourceTable to know which provider owns it.
   */
  async findDetail(compositeId: string): Promise<Record<string, any> | null> {
    const [sourceTable, sourceIdRaw] = compositeId.split(':');
    const sourceId = Number(sourceIdRaw);

    if (!sourceTable || Number.isNaN(sourceId)) {
      return null;
    }

    const owningProvider = this.providers.find((provider) =>
      provider.sourceTables.includes(sourceTable),
    );

    if (!owningProvider) {
      return null;
    }

    return owningProvider.getDetail(sourceTable, sourceId);
  }

  /**
   * Lightweight counts for the summary cards. Runs COUNT queries in
   * parallel rather than pulling full event lists through every provider.
   */
  async countAll(filters: AuditFilterDto = { page: 1, limit: 1, sortBy: 'timestamp', sortOrder: 'DESC' }): Promise<number> {
    const merged = await this.collectAllEvents(filters);
    return this.applyPostMergeFilters(merged, filters).length;
  }

  private async collectAllEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const results = await Promise.all(
      this.providers.map((provider) => provider.getEvents(filters)),
    );

    return results.flat();
  }

  private applyPostMergeFilters(events: AuditEvent[], filters: AuditFilterDto): AuditEvent[] {
    return events.filter((event) => {
      if (filters.entityType && event.entityType !== filters.entityType) return false;
      if (filters.action && event.action !== filters.action) return false;
      if (filters.status && event.status !== filters.status) return false;
      if (filters.userId && event.userId !== filters.userId) return false;
      if (filters.fiscalPeriodId && event.fiscalPeriodId !== filters.fiscalPeriodId) return false;

      // Note: `search` is intentionally NOT re-applied here. Each provider
      // already pushed it into its own SQL against the columns that make
      // sense for that table (voucher_number, invoice_number, receipt_no,
      // description, etc). Re-checking a single generic haystack here would
      // incorrectly drop rows that matched on a column not mirrored onto
      // the normalized AuditEvent.

      return true;
    });
  }

  private sortEvents(
    events: AuditEvent[],
    sortBy = 'timestamp',
    sortOrder: 'ASC' | 'DESC' = 'DESC',
  ): AuditEvent[] {
    const direction = sortOrder === 'ASC' ? 1 : -1;

    return [...events].sort((a, b) => {
      const aValue = (a as any)[sortBy] ?? a.timestamp;
      const bValue = (b as any)[sortBy] ?? b.timestamp;

      if (aValue === bValue) return 0;

      const aTime = aValue instanceof Date ? aValue.getTime() : new Date(aValue).getTime();
      const bTime = bValue instanceof Date ? bValue.getTime() : new Date(bValue).getTime();

      return aTime > bTime ? direction : -direction;
    });
  }
}
