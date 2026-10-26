import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import {
  CoaRawRow,
  OpeningBalanceRawRow,
  PeriodBalanceRawRow,
} from '../interfaces/trial-balance.interface';
import { ProfitLossRawRow } from '../interfaces/profit-loss.interface';
import { CashAccountBalanceRow, CashFlowCounterRow } from '../interfaces/cash-flow.interface';
import { BalanceSheetRawRow } from '../interfaces/balance-sheet.interface';

/**
 * Journals with these reference_type values are opening-balance entries.
 * They are ALWAYS treated as opening, whatever date they were posted on.
 * (Trial Balance, Cash Flow and any other report share this definition.)
 */
const OPENING_REFERENCE_TYPES = ['OPENING_BALANCE', 'OPENING', 'PARTY_OPENING_IMPORT'];

/**
 * Checks the reference_type stored on the GL row itself (gle.reference_type),
 * so no join to journal_entries is needed for the trial balance queries.
 */
const IS_OPENING_GLE_SQL = `COALESCE(gle.reference_type, '') IN (${OPENING_REFERENCE_TYPES.map(
  (t) => `'${t}'`,
).join(',')})`;

/** Same check, but via the joined journal header (used by cash flow queries). */
const IS_OPENING_SQL = OPENING_REFERENCE_TYPES.length
  ? `COALESCE(je.reference_type, '') IN (${OPENING_REFERENCE_TYPES.map((t) => `'${t}'`).join(',')})`
  : '0=1';

@Injectable()
export class ReportsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─────────────────────────────────────────────
  // Trial Balance
  // ─────────────────────────────────────────────

  async getChartOfAccounts(): Promise<CoaRawRow[]> {
    return this.dataSource.query(
      `SELECT id, code, name, parent_id, account_type, is_group, allow_posting, is_active
      FROM chart_of_accounts
      ORDER BY code`,
    );
  }

  /**
   * Net debit/credit per account that counts as OPENING for the period:
   *  - everything posted before fromDate, PLUS
   *  - any opening-balance journal (OPENING_REFERENCE_TYPES) posted up to toDate,
   *    even if its posting_date falls inside the period.
   */
  async getOpeningBalances(fromDate: string, toDate?: string) {
    const upTo = toDate ?? fromDate;
    const rows: OpeningBalanceRawRow[] = await this.dataSource.query(
      `SELECT gle.account_id AS account_id,
              SUM(gle.debit)  AS opening_debit,
              SUM(gle.credit) AS opening_credit
      FROM general_ledger_entries gle
      WHERE gle.posting_date < ?
         OR (${IS_OPENING_GLE_SQL}
             AND gle.posting_date < DATE_ADD(?, INTERVAL 1 DAY))
      GROUP BY gle.account_id`,
      [fromDate, upTo],
    );
    return new Map(rows.map((r) => [Number(r.account_id), r]));
  }

  /**
   * Net debit/credit per account posted within [fromDate, toDate],
   * EXCLUDING opening-balance journals (those are in getOpeningBalances).
   */
  async getPeriodBalances(fromDate: string, toDate: string) {
    const rows: PeriodBalanceRawRow[] = await this.dataSource.query(
      `SELECT gle.account_id AS account_id,
              SUM(gle.debit)  AS period_debit,
              SUM(gle.credit) AS period_credit
      FROM general_ledger_entries gle
      WHERE gle.posting_date >= ?
        AND gle.posting_date <  DATE_ADD(?, INTERVAL 1 DAY)
        AND NOT (${IS_OPENING_GLE_SQL})
      GROUP BY gle.account_id`,
      [fromDate, toDate],
    );
    return new Map(rows.map((r) => [Number(r.account_id), r]));
  }

  // ── Cash Flow ──────────────────────────────────────────────

  /** Ledgers explicitly mapped as bank / payment-mode ledgers. */
  async getMappedCashAccountIds(): Promise<number[]> {
    const rows: Array<{ id: number }> = await this.dataSource.query(
      `
        SELECT ledger_account_id AS id
        FROM bank_ledger_mapping
        WHERE ledger_account_id IS NOT NULL

        UNION

        SELECT ledger_account_id AS id
        FROM payment_mode
        WHERE is_active = 1
          AND ledger_account_id IS NOT NULL
      `,
    );

    return rows.map((r) => Number(r.id));
  }

  /** Opening / period receipts / period payments for each cash ledger. */
  async getCashAccountBalances(
    cashIds: number[],
    fromDate: string,
    toDate: string,
  ): Promise<CashAccountBalanceRow[]> {
    if (!cashIds.length) return [];
    const ph = cashIds.map(() => '?').join(',');
    return this.dataSource.query(
      `SELECT gle.account_id AS account_id,
        SUM(CASE WHEN gle.posting_date < ? OR ${IS_OPENING_SQL}
                  THEN gle.debit - gle.credit ELSE 0 END) AS opening,
        SUM(CASE WHEN NOT (gle.posting_date < ? OR ${IS_OPENING_SQL})
                  THEN gle.debit ELSE 0 END)              AS receipts,
        SUM(CASE WHEN NOT (gle.posting_date < ? OR ${IS_OPENING_SQL})
                  THEN gle.credit ELSE 0 END)             AS payments
      FROM general_ledger_entries gle
      LEFT JOIN journal_entries je ON je.id = gle.journal_entry_id
      WHERE gle.posting_date < DATE_ADD(?, INTERVAL 1 DAY)
        AND gle.account_id IN (${ph})
      GROUP BY gle.account_id`,
      [fromDate, fromDate, fromDate, toDate, ...cashIds],
    );
  }

  /**
   * Cash effect per counter-account: for every journal that touches a cash
   * ledger, each NON-cash line contributes (credit - debit). Cash↔cash
   * transfers have no non-cash lines and drop out automatically.
   */
  async getCashCounterFlows(
    cashIds: number[],
    fromDate: string,
    toDate: string,
  ): Promise<CashFlowCounterRow[]> {
    if (!cashIds.length) return [];

    const ph = cashIds.map(() => '?').join(',');

    return this.dataSource.query(
      `
        SELECT
          gle.account_id AS account_id,

          SUM(
            GREATEST(
              gle.credit - gle.debit,
              0
            )
          ) AS inflow,

          SUM(
            GREATEST(
              gle.debit - gle.credit,
              0
            )
          ) AS outflow

        FROM general_ledger_entries gle

        INNER JOIN journal_entries je
          ON je.id = gle.journal_entry_id
        AND je.is_posted = 1

        WHERE gle.posting_date >= ?
          AND gle.posting_date < DATE_ADD(?, INTERVAL 1 DAY)

          /**
           * Counter account must not be one of the
           * currently selected cash ledgers.
           */
          AND gle.account_id NOT IN (${ph})

          /**
           * Never treat opening balances as cash-flow movement.
           */
          AND NOT (${IS_OPENING_SQL})

          /**
           * Journal must touch one of the selected
           * cash/bank ledgers.
           */
          AND gle.journal_entry_id IN (

            SELECT DISTINCT
              g2.journal_entry_id

            FROM general_ledger_entries g2

            INNER JOIN journal_entries je2
              ON je2.id = g2.journal_entry_id
            AND je2.is_posted = 1

            WHERE g2.account_id IN (${ph})

              AND g2.journal_entry_id IS NOT NULL

              AND g2.posting_date >= ?

              AND g2.posting_date < DATE_ADD(?, INTERVAL 1 DAY)
          )

        GROUP BY gle.account_id
      `,
      [
        fromDate,
        toDate,

        ...cashIds,

        ...cashIds,
        fromDate,
        toDate,
      ],
    );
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

  /** Distinct account natures present in COA (active rows). */
  async getAccountTypes(): Promise<string[]> {
    const rows: Array<{ account_type: string }> = await this.dataSource.query(
      `SELECT DISTINCT UPPER(TRIM(account_type)) AS account_type
      FROM chart_of_accounts
      WHERE account_type IS NOT NULL
        AND TRIM(account_type) <> ''
        AND is_active = 1
      ORDER BY account_type`,
    );
    return rows.map((r) => r.account_type);
  }

  /**
   * All groups usable as TB filters (any is_group=1 node, not only roots).
   * Frontend can still show roots-only if preferred.
   */
  async getFilterGroups(): Promise<
    Array<{ id: number; code: string; name: string; parent_id: number | null; account_type: string }>
  > {
    return this.dataSource.query(
      `SELECT id, code, name, parent_id, account_type
      FROM chart_of_accounts
      WHERE is_group = 1
        AND is_active = 1
      ORDER BY code`,
    );
  }
}