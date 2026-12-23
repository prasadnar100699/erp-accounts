import { Injectable, Logger } from '@nestjs/common';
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

/**
 * IMPORTANT — READ BEFORE USING
 * ------------------------------------------------------------------
 * Same caveat as ExpenseAuditProvider: `fx_daily_rates` and
 * `fx_revaluation_run` exist in `SHOW TABLES` but no `DESC` output was
 * provided. This does defensive `SELECT *` + dynamic field lookup rather
 * than inventing a column list. Swap in real column names + push filtering
 * into SQL once you share `DESC fx_daily_rates;` / `DESC fx_revaluation_run;`.
 * ------------------------------------------------------------------
 */
@Injectable()
export class FXAuditProvider implements AuditProvider {
  private readonly logger = new Logger(FXAuditProvider.name);

  readonly sourceTables = [
    AuditSourceTable.FX_DAILY_RATES,
    AuditSourceTable.FX_REVALUATION,
  ];

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    if (filters.module && filters.module !== AuditModule.FX) {
      return [];
    }

    const [rateEvents, revaluationEvents] = await Promise.all([
      this.getRateEvents(filters),
      this.getRevaluationEvents(filters),
    ]);

    return [...rateEvents, ...revaluationEvents];
  }

  private async getRateEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    let rows: any[];

    try {
      rows = await this.dataSource.query(
        `SELECT * FROM fx_daily_rates ORDER BY id DESC LIMIT 5000`,
      );
    } catch (error) {
      this.logger.warn(`Could not read fx_daily_rates: ${error.message}`);
      return [];
    }

    const events: AuditEvent[] = [];

    for (const row of rows) {
      const timestamp = row.created_at ?? row.rate_date ?? row.updated_at;
      if (!timestamp) continue;

      if (filters.fromDate && new Date(timestamp) < new Date(filters.fromDate)) continue;
      if (filters.toDate && new Date(timestamp) > new Date(`${filters.toDate} 23:59:59`)) continue;

      const currencyPair =
        row.currency_pair ?? `${row.base_currency ?? ''}/${row.quote_currency ?? row.currency ?? ''}`;

      if (filters.search && !currencyPair.includes(filters.search)) continue;

      const isUpdate = row.updated_at && row.created_at && row.updated_at !== row.created_at;

      events.push({
        id: `${AuditSourceTable.FX_DAILY_RATES}:${row.id}:${isUpdate ? 'UPDATE' : 'CREATE'}`,
        sourceTable: AuditSourceTable.FX_DAILY_RATES,
        sourceId: row.id,
        timestamp: isUpdate ? row.updated_at : timestamp,
        module: AuditModule.FX,
        entityType: AuditEntity.FX_RATE,
        entityId: String(row.id),
        action: isUpdate ? AuditAction.UPDATE : AuditAction.CREATE,
        status: AuditStatus.SUCCESS,
        referenceNumber: currencyPair || undefined,
        userId: row.created_by ?? undefined,
        remarks: `Rate: ${row.rate ?? row.exchange_rate ?? ''}`,
        metadata: { rate: row.rate ?? row.exchange_rate },
      });
    }

    return events;
  }

  private async getRevaluationEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    let rows: any[];

    try {
      rows = await this.dataSource.query(
        `SELECT * FROM fx_revaluation_run ORDER BY id DESC LIMIT 5000`,
      );
    } catch (error) {
      this.logger.warn(`Could not read fx_revaluation_run: ${error.message}`);
      return [];
    }

    const events: AuditEvent[] = [];

    for (const row of rows) {
      const timestamp = row.created_at ?? row.run_date;
      if (!timestamp) continue;

      if (filters.fromDate && new Date(timestamp) < new Date(filters.fromDate)) continue;
      if (filters.toDate && new Date(timestamp) > new Date(`${filters.toDate} 23:59:59`)) continue;

      const gainLoss = row.gain_loss ?? row.total_gain_loss ?? row.net_amount;

      events.push({
        id: `${AuditSourceTable.FX_REVALUATION}:${row.id}:SYNC`,
        sourceTable: AuditSourceTable.FX_REVALUATION,
        sourceId: row.id,
        timestamp,
        module: AuditModule.FX,
        entityType: AuditEntity.FX_REVALUATION,
        entityId: String(row.id),
        action: AuditAction.POST,
        status: this.mapStatus(row.status),
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        companyKey: row.company_id ?? row.company_key ?? undefined,
        userId: row.run_by ?? row.created_by ?? undefined,
        remarks: gainLoss !== undefined ? `Gain/Loss: ${gainLoss}` : undefined,
        metadata: { status: row.status },
      });
    }

    return events;
  }

  private mapStatus(status: string): AuditStatus {
    const normalized = String(status ?? '').toUpperCase();
    if (/fail|error/i.test(normalized)) return AuditStatus.FAILED;
    if (/pending|running/i.test(normalized)) return AuditStatus.PENDING;
    return AuditStatus.SUCCESS;
  }

  async getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null> {
    const table =
      sourceTable === AuditSourceTable.FX_DAILY_RATES
        ? 'fx_daily_rates'
        : sourceTable === AuditSourceTable.FX_REVALUATION
          ? 'fx_revaluation_run'
          : null;

    if (!table) return null;

    const [row] = await this.dataSource.query(`SELECT * FROM ${table} WHERE id = ?`, [sourceId]);

    return row ? { record: row } : null;
  }
}
