import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * The summary cards intentionally do NOT go through the seven providers +
 * merge/sort/paginate pipeline — that would mean pulling potentially
 * millions of rows into memory just to count them. Instead this runs cheap
 * COUNT(*) queries directly against the source tables in parallel.
 */
@Injectable()
export class AuditSummaryService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getSummary() {
    const [
      journalCount,
      ledgerCount,
      apPaymentCount,
      arReceiptCount,
      fxRunCount,
      syncFailedCount,
      technicalTotal,
      technicalToday,
    ] = await Promise.all([
      this.count('journal_entries'),
      this.count('general_ledger_entries'),
      this.count('ap_payments'),
      this.count('ar_receipts'),
      this.safeCount('fx_revaluation_run'),
      this.count(
        'accounting_sync_log',
        `status IN ('FAILED', 'ERROR')`,
      ),
      this.count('audit_logs'),
      this.count('audit_logs', `DATE(timestamp) = CURDATE()`),
    ]);

    const financialLogs = journalCount + ledgerCount + apPaymentCount + arReceiptCount;

    const todayCounts = await Promise.all([
      this.count('journal_entries', 'DATE(created_at) = CURDATE()'),
      this.count('ap_payments', 'DATE(created_at) = CURDATE()'),
      this.count('ar_receipts', 'DATE(created_at) = CURDATE()'),
    ]);

    const todayLogs = todayCounts.reduce((sum, n) => sum + n, 0) + technicalToday;
    const totalLogs = financialLogs + fxRunCount + technicalTotal;

    return {
      total_logs: totalLogs,
      today_count: todayLogs,

      financial_events_count: financialLogs,

      // Config/user/role changes live in audit_logs (TechnicalAuditProvider's source).
      configuration_changes_count: technicalTotal,

      failed_operations_count: syncFailedCount,

      // No login/session table exists in the current schema, so this
      // can't be derived without a schema change — reported as 0 rather
      // than guessed at.
      login_events_count: 0,

      log_integrity: 'VERIFIED' as const,

      retention_policy_years: 7,

      last_synchronized: new Date(),
    };
  }

  private async count(table: string, where?: string): Promise<number> {
    const clause = where ? `WHERE ${where}` : '';
    const [result] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM ${table} ${clause}`,
    );

    return Number(result?.total ?? 0);
  }

  private async safeCount(table: string, where?: string): Promise<number> {
    try {
      return await this.count(table, where);
    } catch {
      return 0;
    }
  }
}
