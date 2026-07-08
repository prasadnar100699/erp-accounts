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
 * `expense_vouchers` and `expense_claims` appeared in `SHOW TABLES` but no
 * `DESC` output was provided for them, unlike every other table in this
 * module. Per the "do not invent columns" requirement, this provider does
 * NOT hard-code column names into its SQL. Instead it does `SELECT *`,
 * pulls the row's own timestamp columns dynamically, and maps a handful of
 * likely field names (status/amount/reference) defensively.
 *
 * Once you run `DESC expense_vouchers;` and `DESC expense_claims;`, replace
 * `resolveRows()` with an explicit column list and push date/search
 * filtering into SQL, the same way GLAuditProvider / APAuditProvider do —
 * that's both faster and removes the guesswork below.
 * ------------------------------------------------------------------
 */
@Injectable()
export class ExpenseAuditProvider implements AuditProvider {
  private readonly logger = new Logger(ExpenseAuditProvider.name);

  readonly sourceTables = [
    AuditSourceTable.EXPENSE_VOUCHERS,
    AuditSourceTable.EXPENSE_CLAIMS,
  ];

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    if (filters.module && filters.module !== AuditModule.EXPENSES) {
      return [];
    }

    const [voucherEvents, claimEvents] = await Promise.all([
      this.getRowsAsEvents('expense_vouchers', AuditSourceTable.EXPENSE_VOUCHERS, AuditEntity.EXPENSE_VOUCHER, filters),
      this.getRowsAsEvents('expense_claims', AuditSourceTable.EXPENSE_CLAIMS, AuditEntity.EXPENSE_CLAIM, filters),
    ]);

    return [...voucherEvents, ...claimEvents];
  }

  private async getRowsAsEvents(
    table: string,
    sourceTable: AuditSourceTable,
    entityType: AuditEntity,
    filters: AuditFilterDto,
  ): Promise<AuditEvent[]> {
    let rows: any[];

    try {
      rows = await this.dataSource.query(
        `SELECT * FROM ${table} ORDER BY id DESC LIMIT 5000`,
      );
    } catch (error) {
      this.logger.warn(`Could not read ${table} - confirm the table/columns still exist: ${error.message}`);
      return [];
    }

    const events: AuditEvent[] = [];

    for (const row of rows) {
      const createdAt = row.created_at ?? row.createdAt ?? row.date ?? null;
      if (!createdAt) continue;

      if (filters.fromDate && new Date(createdAt) < new Date(filters.fromDate)) continue;
      if (filters.toDate && new Date(createdAt) > new Date(`${filters.toDate} 23:59:59`)) continue;

      const referenceNumber =
        row.voucher_number ?? row.claim_number ?? row.reference_number ?? row.reference_no ?? undefined;

      if (filters.search && referenceNumber && !String(referenceNumber).includes(filters.search)) {
        continue;
      }

      const status = String(row.status ?? '').toUpperCase();
      const fiscalPeriodId = row.fiscal_period_id ?? undefined;
      const userId = row.created_by ?? row.user_id ?? undefined;
      const companyKey = row.company_id ?? row.company_key ?? undefined;

      events.push({
        id: `${sourceTable}:${row.id}:CREATE`,
        sourceTable,
        sourceId: row.id,
        timestamp: createdAt,
        module: AuditModule.EXPENSES,
        entityType,
        entityId: String(row.id),
        action: AuditAction.CREATE,
        status: this.mapStatus(status),
        referenceNumber,
        companyKey,
        fiscalPeriodId,
        userId,
        remarks: row.remarks ?? row.description ?? undefined,
        metadata: { rawStatus: row.status, amount: row.amount ?? row.total_amount },
      });

      const approvedAt = row.approved_at ?? row.approval_date;
      if (approvedAt) {
        events.push({
          id: `${sourceTable}:${row.id}:APPROVE`,
          sourceTable,
          sourceId: row.id,
          timestamp: approvedAt,
          module: AuditModule.EXPENSES,
          entityType,
          entityId: String(row.id),
          action: AuditAction.APPROVE,
          status: AuditStatus.SUCCESS,
          referenceNumber,
          companyKey,
          fiscalPeriodId,
          userId: row.approved_by ?? undefined,
        });
      }

      const paidAt = row.paid_at ?? row.payment_date;
      if (paidAt) {
        events.push({
          id: `${sourceTable}:${row.id}:PAY`,
          sourceTable,
          sourceId: row.id,
          timestamp: paidAt,
          module: AuditModule.EXPENSES,
          entityType,
          entityId: String(row.id),
          action: AuditAction.POST,
          status: AuditStatus.SUCCESS,
          referenceNumber,
          companyKey,
          fiscalPeriodId,
          userId: row.paid_by ?? undefined,
          remarks: 'Voucher posted / paid',
        });
      }
    }

    return events;
  }

  private mapStatus(status: string): AuditStatus {
    if (/fail|reject/i.test(status)) return AuditStatus.FAILED;
    if (/pending|draft|waiting/i.test(status)) return AuditStatus.PENDING;
    return AuditStatus.SUCCESS;
  }

  async getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null> {
    const table =
      sourceTable === AuditSourceTable.EXPENSE_VOUCHERS
        ? 'expense_vouchers'
        : sourceTable === AuditSourceTable.EXPENSE_CLAIMS
          ? 'expense_claims'
          : null;

    if (!table) return null;

    const [row] = await this.dataSource.query(`SELECT * FROM ${table} WHERE id = ?`, [sourceId]);

    return row ? { record: row } : null;
  }
}
