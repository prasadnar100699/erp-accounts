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
export class GLAuditProvider implements AuditProvider {
  readonly sourceTables = [
    AuditSourceTable.JOURNAL_ENTRIES,
    AuditSourceTable.GENERAL_LEDGER,
  ];

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    if (filters.module && filters.module !== AuditModule.GL) {
      return [];
    }

    const [journalEvents, ledgerEvents] = await Promise.all([
      this.getJournalEvents(filters),
      this.getLedgerEvents(filters),
    ]);

    return [...journalEvents, ...ledgerEvents];
  }

  private async getJournalEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('je.created_at', filters, conditions, params);
    AuditQueryUtil.search(
      ['je.voucher_number', 'je.reference_number', 'je.description'],
      filters,
      conditions,
      params,
    );
    AuditQueryUtil.equals('je.fiscal_period_id', filters.fiscalPeriodId, conditions, params);
    AuditQueryUtil.equals('je.posted_by', filters.userId, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT je.id, je.date, je.description, je.company_id, je.branch_id,
              je.reference_type, je.reference_id, je.reference_number,
              je.voucher_type, je.voucher_number, je.is_posted,
              je.is_system_generated, je.posted_at, je.posted_by,
              je.fiscal_period_id, je.created_at
       FROM journal_entries je
       ${where}
       ORDER BY je.created_at DESC
       LIMIT 5000`,
      params,
    );

    const events: AuditEvent[] = [];

    for (const row of rows) {
      // journal_entries has no explicit "is_reversal" flag. We derive it
      // from voucher_type / description since the schema is final and
      // can't be extended with a real flag.
      const isReversal =
        row.voucher_type === 'REVERSAL' ||
        (row.description && /revers/i.test(row.description));

      const referenceNumber = row.voucher_number || row.reference_number || undefined;

      events.push({
        id: `${AuditSourceTable.JOURNAL_ENTRIES}:${row.id}:CREATE`,
        sourceTable: AuditSourceTable.JOURNAL_ENTRIES,
        sourceId: row.id,
        timestamp: row.created_at,
        module: AuditModule.GL,
        entityType: AuditEntity.JOURNAL_ENTRY,
        entityId: String(row.id),
        action: isReversal ? AuditAction.REVERSE : AuditAction.CREATE,
        status: AuditStatus.SUCCESS,
        referenceNumber,
        companyKey: row.company_id ?? undefined,
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        userId: row.posted_by ?? undefined,
        remarks: row.description ?? undefined,
        metadata: {
          voucherType: row.voucher_type,
          isSystemGenerated: !!row.is_system_generated,
          branchId: row.branch_id,
        },
      });

      if (row.is_posted) {
        events.push({
          id: `${AuditSourceTable.JOURNAL_ENTRIES}:${row.id}:POST`,
          sourceTable: AuditSourceTable.JOURNAL_ENTRIES,
          sourceId: row.id,
          timestamp: row.posted_at || row.created_at,
          module: AuditModule.GL,
          entityType: AuditEntity.JOURNAL_ENTRY,
          entityId: String(row.id),
          action: AuditAction.POST,
          status: AuditStatus.SUCCESS,
          referenceNumber,
          companyKey: row.company_id ?? undefined,
          fiscalPeriodId: row.fiscal_period_id ?? undefined,
          userId: row.posted_by ?? undefined,
          remarks: row.description ?? undefined,
        });
      }
    }

    return events;
  }

  private async getLedgerEvents(filters: AuditFilterDto): Promise<AuditEvent[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    AuditQueryUtil.dateRange('gle.created_at', filters, conditions, params);
    AuditQueryUtil.search(['gle.reference_number', 'gle.description'], filters, conditions, params);
    AuditQueryUtil.equals('gle.fiscal_period_id', filters.fiscalPeriodId, conditions, params);
    AuditQueryUtil.equals('gle.posted_by', filters.userId, conditions, params);

    const where = AuditQueryUtil.buildWhere(conditions);

    const rows = await this.dataSource.query(
      `SELECT gle.id, gle.posting_date, gle.account_id, gle.fiscal_period_id,
              gle.debit, gle.credit, gle.company_id, gle.branch_id,
              gle.reference_type, gle.reference_id, gle.reference_number,
              gle.description, gle.journal_entry_id, gle.posted_by, gle.created_at
       FROM general_ledger_entries gle
       ${where}
       ORDER BY gle.created_at DESC
       LIMIT 5000`,
      params,
    );

    // A row existing in general_ledger_entries means it has already been
    // posted (this table is the posted ledger, not a draft), so we emit
    // it as a POST action rather than CREATE.
    return rows.map(
      (row: any): AuditEvent => ({
        id: `${AuditSourceTable.GENERAL_LEDGER}:${row.id}:POST`,
        sourceTable: AuditSourceTable.GENERAL_LEDGER,
        sourceId: row.id,
        timestamp: row.created_at,
        module: AuditModule.GL,
        entityType: AuditEntity.GENERAL_LEDGER,
        entityId: String(row.id),
        action: AuditAction.POST,
        status: AuditStatus.SUCCESS,
        referenceNumber: row.reference_number ?? undefined,
        companyKey: row.company_id ?? undefined,
        fiscalPeriodId: row.fiscal_period_id ?? undefined,
        userId: row.posted_by ?? undefined,
        remarks: row.description ?? undefined,
        metadata: {
          accountId: row.account_id,
          debit: row.debit,
          credit: row.credit,
          journalEntryId: row.journal_entry_id,
          referenceType: row.reference_type,
        },
      }),
    );
  }

  async getDetail(sourceTable: string, sourceId: number): Promise<Record<string, any> | null> {
    if (sourceTable === AuditSourceTable.JOURNAL_ENTRIES) {
      const [journal] = await this.dataSource.query(
        `SELECT * FROM journal_entries WHERE id = ?`,
        [sourceId],
      );

      if (!journal) return null;

      const lines = await this.dataSource.query(
        `SELECT * FROM journal_lines WHERE journal_id = ?`,
        [sourceId],
      );

      const ledgerEntries = await this.dataSource.query(
        `SELECT * FROM general_ledger_entries WHERE journal_entry_id = ?`,
        [sourceId],
      );

      return { journal, lines, ledgerEntries };
    }

    if (sourceTable === AuditSourceTable.GENERAL_LEDGER) {
      const [ledgerEntry] = await this.dataSource.query(
        `SELECT * FROM general_ledger_entries WHERE id = ?`,
        [sourceId],
      );

      if (!ledgerEntry) return null;

      const journal = ledgerEntry.journal_entry_id
        ? await this.dataSource.query(`SELECT * FROM journal_entries WHERE id = ?`, [
            ledgerEntry.journal_entry_id,
          ])
        : [];

      return { ledgerEntry, journal: journal[0] ?? null };
    }

    return null;
  }
}
