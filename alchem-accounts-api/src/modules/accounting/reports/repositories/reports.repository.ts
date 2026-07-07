import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import {
  CoaRawRow,
  OpeningBalanceRawRow,
  PeriodBalanceRawRow,
} from '../interfaces/trial-balance.interface';
import { ProfitLossRawRow } from '../interfaces/profit-loss.interface';
import { CashFlowRawRow } from '../interfaces/cash-flow.interface';
import { BalanceSheetRawRow } from '../interfaces/balance-sheet.interface';

@Injectable()
export class ReportsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─────────────────────────────────────────────
  // Trial Balance
  // ─────────────────────────────────────────────

  async getChartOfAccounts(): Promise<CoaRawRow[]> {
    return this.dataSource.query(
      `SELECT id, code, name, parent_id, account_type, is_group, allow_posting
       FROM chart_of_accounts
       WHERE is_active = 1
       ORDER BY code`,
    );
  }

  /** Net debit/credit per account for everything posted before fromDate. */
  async getOpeningBalances(fromDate: string): Promise<Map<number, OpeningBalanceRawRow>> {
    const rows: OpeningBalanceRawRow[] = await this.dataSource.query(
      `SELECT
         gle.account_id AS account_id,
         SUM(gle.debit)  AS opening_debit,
         SUM(gle.credit) AS opening_credit
       FROM general_ledger_entries gle
       WHERE gle.posting_date < ?
       GROUP BY gle.account_id`,
      [fromDate],
    );

    return new Map(rows.map((r) => [Number(r.account_id), r]));
  }

  /** Net debit/credit per account posted within [fromDate, toDate]. */
  async getPeriodBalances(fromDate: string, toDate: string): Promise<Map<number, PeriodBalanceRawRow>> {
    const rows: PeriodBalanceRawRow[] = await this.dataSource.query(
      `SELECT
         gle.account_id AS account_id,
         SUM(gle.debit)  AS period_debit,
         SUM(gle.credit) AS period_credit
       FROM general_ledger_entries gle
       WHERE gle.posting_date BETWEEN ? AND ?
       GROUP BY gle.account_id`,
      [fromDate, toDate],
    );

    return new Map(rows.map((r) => [Number(r.account_id), r]));
  }

  // ─────────────────────────────────────────────
  // Profit & Loss
  // ─────────────────────────────────────────────

  async getProfitLossData(fromDate: string, toDate: string): Promise<ProfitLossRawRow[]> {
    return this.dataSource.query(
      `SELECT
         coa.id            AS id,
         coa.code          AS account_code,
         coa.name          AS account_name,
         coa.account_type  AS account_type,
         SUM(gle.debit)    AS total_debit,
         SUM(gle.credit)   AS total_credit
       FROM general_ledger_entries gle
       JOIN chart_of_accounts coa ON coa.id = gle.account_id
       WHERE gle.posting_date BETWEEN ? AND ?
         AND coa.account_type IN ('INCOME', 'EXPENSE')
       GROUP BY coa.id, coa.code, coa.name, coa.account_type`,
      [fromDate, toDate],
    );
  }

  // ─────────────────────────────────────────────
  // Cash Flow
  // ─────────────────────────────────────────────

  async getCashFlowEntries(fromDate: string, toDate: string): Promise<CashFlowRawRow[]> {
    return this.dataSource.query(
      `SELECT
         coa.id           AS id,
         coa.code         AS code,
         coa.name         AS name,
         coa.account_type AS account_type,
         SUM(gle.debit)   AS debit,
         SUM(gle.credit)  AS credit
       FROM general_ledger_entries gle
       JOIN chart_of_accounts coa ON coa.id = gle.account_id
       WHERE gle.posting_date BETWEEN ? AND ?
       GROUP BY coa.id, coa.code, coa.name, coa.account_type`,
      [fromDate, toDate],
    );
  }

  async getOpeningCashBalance(fromDate: string): Promise<number> {
    const rows = await this.dataSource.query(
      `SELECT
         COALESCE(SUM(gle.debit), 0) - COALESCE(SUM(gle.credit), 0) AS balance
       FROM general_ledger_entries gle
       JOIN chart_of_accounts coa ON coa.id = gle.account_id
       WHERE gle.posting_date < ?
         AND (
           LOWER(coa.name) LIKE '%cash in hand%'
           OR LOWER(coa.name) LIKE '%bank%'
           OR LOWER(coa.name) LIKE '%petty cash%'
         )`,
      [fromDate],
    );

    return rows.length ? Number(rows[0].balance) : 0;
  }

  // ─────────────────────────────────────────────
  // Balance Sheet
  // ─────────────────────────────────────────────

  async getAccountBalances(
    accountType: 'ASSET' | 'LIABILITY' | 'EQUITY',
    toDate: string,
  ): Promise<BalanceSheetRawRow[]> {
    return this.dataSource.query(
      `SELECT
         coa.id             AS id,
         coa.code           AS code,
         coa.name           AS name,
         coa.parent_id      AS parent_id,
         coa.account_type   AS account_type,
         coa.normal_balance AS normal_balance,
         coa.is_group       AS is_group,
         CASE
           WHEN coa.normal_balance = 'CREDIT'
             THEN COALESCE(SUM(gle.credit), 0) - COALESCE(SUM(gle.debit), 0)
           ELSE COALESCE(SUM(gle.debit), 0) - COALESCE(SUM(gle.credit), 0)
         END AS amount
       FROM chart_of_accounts coa
       LEFT JOIN general_ledger_entries gle
         ON gle.account_id = coa.id
         AND gle.posting_date <= ?
       WHERE coa.account_type = ?
         AND coa.is_active = 1
       GROUP BY coa.id, coa.code, coa.name, coa.parent_id, coa.account_type,
                coa.normal_balance, coa.is_group`,
      [toDate, accountType],
    );
  }

  async getCurrentYearProfit(fromDate: string, toDate: string): Promise<number> {
    const rows = await this.dataSource.query(
      `SELECT
         COALESCE(SUM(CASE WHEN coa.account_type = 'INCOME'
           THEN gle.credit - gle.debit ELSE 0 END), 0)
         -
         COALESCE(SUM(CASE WHEN coa.account_type = 'EXPENSE'
           THEN gle.debit - gle.credit ELSE 0 END), 0) AS net_profit
       FROM general_ledger_entries gle
       JOIN chart_of_accounts coa ON coa.id = gle.account_id
       WHERE gle.posting_date BETWEEN ? AND ?
         AND coa.account_type IN ('INCOME', 'EXPENSE')`,
      [fromDate, toDate],
    );

    return rows.length ? Number(rows[0].net_profit) : 0;
  }

  // ─────────────────────────────────────────────
  // Shared lookups
  // ─────────────────────────────────────────────

  async getActiveFiscalPeriod(): Promise<Record<string, any> | null> {
    const rows = await this.dataSource.query(
      `SELECT
         fp.id,
         fp.period_name AS fiscal_name,
         DATE_FORMAT(fp.start_date, '%Y-%m-%d') AS start_date,
         DATE_FORMAT(fp.end_date, '%Y-%m-%d')   AS end_date,
         fp.year,
         cfs.fiscal_year_start_month,
         cfs.fiscal_year_end_month
       FROM company_fiscal_settings cfs
       JOIN fiscal_periods fp ON fp.id = cfs.current_fiscal_period_id
       LIMIT 1`,
    );

    return rows.length ? rows[0] : null;
  }

  async getAccountGroups(): Promise<Array<{ id: number; code: string; name: string }>> {
    return this.dataSource.query(
      `SELECT id, code, name
       FROM chart_of_accounts
       WHERE parent_id IS NULL
         AND is_group = 1
         AND is_active = 1
       ORDER BY code`,
    );
  }
}