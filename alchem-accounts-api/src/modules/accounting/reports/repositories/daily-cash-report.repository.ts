// reports/repositories/daily-cash-report.repository.ts
// One database connection per query; results are merged in JavaScript.
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { fetchUserNames } from '../../../../common/utils/user-key.util';

const ph = (a: unknown[]) => a.map(() => '?').join(',');

export interface CashBookRow {
  id: number;
  source_type: string;
  direction: 'IN' | 'OUT';
  source_id: number;
  source_ref: string | null;
  payment_date: Date | string;
  amount: number;
  currency_code?: string | null;
  narration: string | null;
  receiver_name: string | null;
  pm_code: string | null;
  pm_name: string | null;
  pm_category: string | null;
  ledger_account_id?: number | null;
  ledger_account_code?: string | null;
  ledger_account_name?: string | null;
  journal_entry_id?: number | null;
  journal_balanced?: boolean | number | null;
}

@Injectable()
export class DailyCashReportRepository {
  private readonly logger = new Logger(DailyCashReportRepository.name);
  private readonly userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';
  /** ASSUMPTION: change if your sales-return / credit-note table is named differently. */
  private readonly returnTable = process.env.SALES_RETURN_TABLE?.trim() || 'sales_return_head';
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';
  private cashTransactionSchemaPromise?: Promise<{
    columns: Set<string>;
    paymentModeColumns: Set<string>;
  }>;

  /**
   * Deployments have used more than one cash_transactions schema. In particular,
   * some databases do not have payment_mode_id at all. Discover columns once so
   * the report does not fail (or silently omit every row) because of that drift.
   */
  private async cashTransactionSchema() {
    if (!this.cashTransactionSchemaPromise) {
      this.cashTransactionSchemaPromise = (async () => {
        const cashColumns = await this.accountsDs.query('SHOW COLUMNS FROM cash_transactions');
        const columns = new Set<string>(
          cashColumns.map((row: any) => String(row.Field ?? row.field ?? '').toLowerCase()).filter(Boolean),
        );

        let paymentModeColumns = new Set<string>();
        try {
          const tableRows = await this.accountsDs.query("SHOW TABLES LIKE 'payment_mode'");
          if (tableRows.length) {
            const modeColumns = await this.accountsDs.query('SHOW COLUMNS FROM payment_mode');
            paymentModeColumns = new Set<string>(
              modeColumns.map((row: any) => String(row.Field ?? row.field ?? '').toLowerCase()).filter(Boolean),
            );
          }
        } catch (error) {
          this.logger.warn(`Could not inspect payment_mode schema; using cash_transactions fields only: ${String(error)}`);
        }

        return { columns, paymentModeColumns };
      })().catch((error) => {
        this.cashTransactionSchemaPromise = undefined;
        throw error;
      });
    }
    return this.cashTransactionSchemaPromise;
  }

  private async paymentModeExpressions() {
    const { columns, paymentModeColumns } = await this.cashTransactionSchema();
    const canJoinPaymentMode =
      columns.has('payment_mode_id') &&
      paymentModeColumns.has('id');

    if (canJoinPaymentMode) {
      return {
        joinSql: 'LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id',
        codeExpr: 'pm.code',
        nameExpr: 'pm.name',
        categoryExpr: 'pm.category',
      };
    }

    // Legacy/current deployments may store a mode string directly on the row.
    const directCode = ['payment_mode_code', 'mode_code'].find((column) => columns.has(column));
    const directName = ['payment_mode_name', 'payment_mode'].find((column) => columns.has(column));
    const directCategory = ['payment_mode_category', 'mode_category'].find((column) => columns.has(column));

    return {
      joinSql: '',
      codeExpr: directCode ? `ct.\`${directCode}\`` : 'NULL',
      nameExpr: directName ? `ct.\`${directName}\`` : 'NULL',
      categoryExpr: directCategory ? `ct.\`${directCategory}\`` : 'NULL',
    };
  }

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
    @InjectDataSource('inventory') private readonly hrmsDataSource: DataSource,
  ) {}

  /**
   * Read every non-cancelled cash transaction for the requested business date
   * and direction. Do not filter by voucher/journal state or assume a particular
   * payment-mode schema here. The detailed transaction register retains every
   * payment mode; summary calculations separately classify Cash / IBB M Plus.
   */
  async cashBook(
    direction: 'IN' | 'OUT',
    from: string,
    to: string,
    companyKey?: number,
  ): Promise<CashBookRow[]> {
    const mode = await this.paymentModeExpressions();
    const { columns } = await this.cashTransactionSchema();
    const journalEntryExpr = columns.has('journal_entry_id') ? 'ct.journal_entry_id' : 'NULL';
    const params: any[] = [direction, from, to];
    // Compare legacy zero dates as strings to avoid an invalid DATETIME comparison.
    const transactionDate = `COALESCE(
      CASE WHEN CAST(ct.payment_date AS CHAR) = '0000-00-00 00:00:00' THEN NULL
           ELSE ct.payment_date END,
      ct.created_at
    )`;

    let sql = `
      SELECT
        ct.id,
        ct.source_type,
        ct.direction,
        ct.source_id,
        ct.source_ref,
        ${transactionDate} AS payment_date,
        COALESCE(ct.local_amount, ct.amount) AS amount,
        COALESCE(ct.local_currency, ct.currency_code) AS currency_code,
        ct.narration,
        ct.receiver_name,
        ${journalEntryExpr} AS journal_entry_id,
        ${mode.codeExpr} AS pm_code,
        ${mode.nameExpr} AS pm_name,
        ${mode.categoryExpr} AS pm_category
      FROM cash_transactions ct
      ${mode.joinSql}
      WHERE UPPER(TRIM(COALESCE(ct.status, ''))) <> 'CANCELLED'
        AND ct.direction = ?
        AND DATE(${transactionDate}) BETWEEN ? AND ?`;

    if (companyKey != null) {
      sql += ` AND (ct.company_key = ? OR ct.company_key IS NULL)`;
      params.push(companyKey);
    }

    sql += ` ORDER BY ${transactionDate}, ct.id`;
    const rows = await this.accountsDs.query(sql, params);
    this.logger.debug(
      `Daily cash report loaded ${rows.length} ${direction} transactions for ${from}..${to}, company ${companyKey ?? 'ALL'}`,
    );
    return rows;
  }

  /**
   * Employee expense disbursements are sourced from the dedicated payment table,
   * not inferred from HRMS approval status or expense-line totals. A payment is
   * reportable only when its payment row, accounting link and journal are posted,
   * and the configured cash/bank ledger has a matching credit for the payment.
   * Journal balance is returned separately so legacy one-sided posted journals
   * remain visible as outflows but can be flagged for accounting correction.
   */
  async employeeExpensePayments(
    from: string,
    to: string,
    companyKey: number,
  ): Promise<CashBookRow[]> {
    const rows = await this.accountsDs.query(
      `SELECT
         p.id,
         CASE WHEN p.expense_kind = 'CLAIM' THEN 'EMPLOYEE_CLAIM' ELSE 'EMPLOYEE_ADVANCE' END AS source_type,
         'OUT' AS direction,
         p.record_id AS source_id,
         p.voucher_number AS source_ref,
         je.date AS payment_date,
         p.amount,
         p.currency_code,
         p.narration,
         NULL AS receiver_name,
         UPPER(TRIM(p.payment_mode)) AS pm_code,
         p.payment_mode AS pm_name,
         NULL AS pm_category,
         p.ledger_account_id,
         coa.code AS ledger_account_code,
         coa.name AS ledger_account_name,
         je.id AS journal_entry_id,
         CASE
           WHEN ABS(COALESCE(jtot.total_debit, 0) - COALESCE(jtot.total_credit, 0)) < 0.01 THEN 1
           ELSE 0
         END AS journal_balanced
       FROM employee_expense_payments p
       LEFT JOIN employee_expense_accounting ea
         ON ea.expense_kind = p.expense_kind
        AND ea.record_id = p.record_id
        AND ea.company_key = p.company_key
       INNER JOIN journal_entries je
         ON je.id = p.journal_entry_id
        AND je.is_posted = 1
       INNER JOIN (
         SELECT journal_id, account_id, SUM(credit) AS credit_amount
         FROM journal_lines
         GROUP BY journal_id, account_id
       ) cash_line
         ON cash_line.journal_id = je.id
        AND cash_line.account_id = p.ledger_account_id
        AND ABS(cash_line.credit_amount - p.amount) < 0.01
       INNER JOIN chart_of_accounts payment_coa
         ON payment_coa.id = cash_line.account_id
        AND UPPER(payment_coa.account_type) = 'ASSET'
        AND (
          LOWER(payment_coa.name) LIKE '%cash%'
          OR LOWER(payment_coa.name) LIKE '%bank%'
          OR LOWER(payment_coa.name) LIKE '%wallet%'
          OR LOWER(payment_coa.name) LIKE '%m plus%'
          OR LOWER(payment_coa.name) LIKE '%m-plus%'
        )
       LEFT JOIN (
         SELECT journal_id, SUM(debit) AS total_debit, SUM(credit) AS total_credit
         FROM journal_lines
         GROUP BY journal_id
       ) jtot ON jtot.journal_id = je.id
       LEFT JOIN chart_of_accounts coa ON coa.id = p.ledger_account_id
       WHERE p.company_key = ?
         AND UPPER(TRIM(p.payment_status)) = 'PAID'
         AND p.is_posted = 1
         AND DATE(je.date) BETWEEN ? AND ?
       ORDER BY je.date, p.id`,
      [companyKey, from, to],
    );

    return rows.map((row: any) => ({
      ...row,
      id: Number(row.id),
      source_id: Number(row.source_id),
      amount: Number(row.amount ?? 0),
      ledger_account_id: Number(row.ledger_account_id ?? 0),
      journal_entry_id: Number(row.journal_entry_id ?? 0),
      journal_balanced: Number(row.journal_balanced ?? 0) === 1,
      payment_date: row.payment_date,
    }));
  }

  /** Posted journal lines linked to cash transactions, for drill-down audit detail. */
  async journalLineDetails(journalIds: number[]) {
    if (!journalIds.length) return [] as Array<{ journalId: number; accountCode: string; accountName: string; debit: number; credit: number; description: string | null }>;
    const rows = await this.accountsDs.query(
      `SELECT jl.journal_id AS journalId, coa.code AS accountCode, coa.name AS accountName,
              COALESCE(jl.debit, 0) AS debit, COALESCE(jl.credit, 0) AS credit,
              jl.description
       FROM journal_lines jl
       LEFT JOIN chart_of_accounts coa ON coa.id = jl.account_id
       WHERE jl.journal_id IN (${ph(journalIds)})
       ORDER BY jl.journal_id, jl.id`, journalIds,
    );
    return rows.map((row: any) => ({
      journalId: Number(row.journalId), accountCode: String(row.accountCode ?? ''),
      accountName: String(row.accountName ?? ''), debit: Number(row.debit ?? 0),
      credit: Number(row.credit ?? 0), description: row.description ?? null,
    }));
  }

  /** Net physical cash in hand (Cash IN - Cash OUT) before the report date. */
  async openingCash(from: string, companyKey?: number): Promise<number> {
    const mode = await this.paymentModeExpressions();
    const params: any[] = [from];
    const transactionDate = `COALESCE(
      CASE WHEN CAST(ct.payment_date AS CHAR) = '0000-00-00 00:00:00' THEN NULL
           ELSE ct.payment_date END,
      ct.created_at
    )`;
    const modeText = `LOWER(CONCAT_WS(' ',
      COALESCE(${mode.codeExpr}, ''),
      COALESCE(${mode.nameExpr}, ''),
      COALESCE(${mode.categoryExpr}, '')
    ))`;
    const cashModeSql = `(
      TRIM(${modeText}) = ''
      OR UPPER(TRIM(COALESCE(${mode.categoryExpr}, ''))) = 'CASH'
      OR UPPER(TRIM(COALESCE(${mode.codeExpr}, ''))) = 'CASH'
      OR ${modeText} REGEXP '(^|[^a-z])cash([^a-z]|$)'
    )`;

    let sql = `
      SELECT COALESCE(
        SUM(
          CASE WHEN ct.direction = 'IN' THEN 1 ELSE -1 END
          * COALESCE(ct.local_amount, ct.amount)
        ),
        0
      ) AS bal
      FROM cash_transactions ct
      ${mode.joinSql}
      WHERE UPPER(TRIM(COALESCE(ct.status, ''))) <> 'CANCELLED'
        AND DATE(${transactionDate}) < ?
        AND ${cashModeSql}`;

    if (companyKey != null) {
      sql += ` AND (ct.company_key = ? OR ct.company_key IS NULL)`;
      params.push(companyKey);
    }

    const rows = await this.accountsDs.query(sql, params);
    return Number(rows?.[0]?.bal ?? 0);
  }

  /** sales_inv_id -> department_id (Sales DB). */
  async invoiceDepartments(ids: number[]): Promise<Map<number, number | null>> {
    const out = new Map<number, number | null>();
    if (!ids.length) return out;
    const rows = await this.salesDs.query(
      `SELECT sales_inv_id, department_id FROM sales_head WHERE sales_inv_id IN (${ph(ids)})`, ids);
    for (const r of rows) out.set(Number(r.sales_inv_id), r.department_id != null ? Number(r.department_id) : null);
    return out;
  }

  /**
   * Credit client receipts -> allocated amount per invoice number (Accounts DB).
   * ASSUMPTION: ar_invoice_state.invoice_no equals sales_head.sales_inv_no.
   */
  async receiptAllocations(receiptIds: number[]) {
    if (!receiptIds.length) return [] as { receipt_id: number; invoice_no: string; amount: number }[];
    const rows = await this.accountsDs.query(
      `SELECT a.receipt_id, s.invoice_no, a.allocated_amount AS amount
       FROM ar_receipt_allocation a
       JOIN ar_invoice_state s ON s.invoice_state_id = a.invoice_state_id
       WHERE a.receipt_id IN (${ph(receiptIds)})`, receiptIds);
    return rows.map((r: any) => ({ receipt_id: Number(r.receipt_id), invoice_no: String(r.invoice_no), amount: Number(r.amount) }));
  }

  /** sales_inv_no -> department_id (Sales DB). */
  async departmentsByInvoiceNo(nos: string[]): Promise<Map<string, number | null>> {
    const out = new Map<string, number | null>();
    const uniq = [...new Set(nos)];
    if (!uniq.length) return out;
    const rows = await this.salesDs.query(
      `SELECT sales_inv_no, department_id FROM sales_head WHERE sales_inv_no IN (${ph(uniq)})`, uniq);
    for (const r of rows) out.set(String(r.sales_inv_no), r.department_id != null ? Number(r.department_id) : null);
    return out;
  }

  async departmentNames(ids: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    if (!ids.length) return out;
    const rows = await this.usersDs.query(
      `SELECT department_key, department_name FROM \`${this.userDb}\`.department_master
       WHERE department_key IN (${ph(ids)})`, ids);
    for (const r of rows) out.set(Number(r.department_key), String(r.department_name ?? ''));
    return out;
  }

  /** All configured departments, including departments with no activity in the period. */
  async allDepartmentNames(): Promise<Map<number, string>> {
    const rows = await this.usersDs.query(
      `SELECT department_key, department_name
         FROM \`${this.userDb}\`.department_master
        WHERE department_key IS NOT NULL
        ORDER BY department_name`,
    );
    const out = new Map<number, string>();
    for (const row of rows) {
      const id = Number(row.department_key);
      if (id > 0) out.set(id, String(row.department_name ?? '').trim());
    }
    return out;
  }



  /** Complete sales invoice register for the report period, including every approval status. */
  async salesInvoiceRegister(from: string, to: string, companyKey?: number) {
    const params: any[] = [from, to];
    let sql = `
      SELECT sh.sales_inv_id AS invoiceId,
             sh.sales_inv_no AS invoiceNo,
             COALESCE(sh.invoice_date, sh.entry_date) AS invoiceDate,
             sh.department_id AS departmentId,
             UPPER(TRIM(COALESCE(sh.client_payment_mode, 'CREDIT'))) AS clientType,
             COALESCE(sh.final_total, 0) AS grossAmount,
             COALESCE(sh.discount_amount, 0) AS discountAmount,
             COALESCE(sh.tax_amount, 0) AS taxAmount,
             COALESCE(NULLIF(sh.final_amount, 0), COALESCE(sh.final_total, 0) + COALESCE(sh.tax_amount, 0)) AS netAmount,
             COALESCE(sh.approval_status, '') AS approvalStatus
      FROM sales_head sh
      WHERE DATE(COALESCE(sh.invoice_date, sh.entry_date)) BETWEEN ? AND ?
        `;
    if (companyKey != null) { sql += ` AND sh.company_key = ?`; params.push(companyKey); }
    sql += ` ORDER BY COALESCE(sh.invoice_date, sh.entry_date), sh.sales_inv_id`;
    return this.salesDs.query(sql, params);
  }

  /** Cumulative collections against invoice IDs/numbers up to the report end date. */
  async invoiceCollections(invoiceIds: number[], invoiceNos: string[], to: string, companyKey?: number) {
    const result = new Map<number, number>();
    if (invoiceIds.length) {
      const params: any[] = [...invoiceIds, to];
      let sql = `SELECT ct.source_id AS invoiceId, SUM(COALESCE(ct.local_amount, ct.amount)) AS received
                 FROM cash_transactions ct
                 WHERE ct.direction = 'IN' AND ct.source_type = 'CASH_SALES_INVOICE'
                   AND ct.source_id IN (${ph(invoiceIds)})
                   AND DATE(COALESCE(
                      CASE
                        WHEN CAST(ct.payment_date AS CHAR) LIKE '0000-00-00%' THEN NULL
                        ELSE ct.payment_date
                      END,
                      ct.created_at
                    )) <= ?
                   AND UPPER(TRIM(COALESCE(ct.status, ''))) <> 'CANCELLED'`;
      if (companyKey != null) { sql += ' AND (ct.company_key = ? OR ct.company_key IS NULL)'; params.push(companyKey); }
      sql += ' GROUP BY ct.source_id';
      const rows = await this.accountsDs.query(sql, params);
      for (const row of rows) result.set(Number(row.invoiceId), Number(row.received ?? 0));
    }
    const uniqueNos = [...new Set(invoiceNos)];
    if (uniqueNos.length) {
      const params: any[] = [to, ...uniqueNos];
      let sql = `SELECT s.invoice_no AS invoiceNo, SUM(a.allocated_amount) AS received
                 FROM ar_receipt_allocation a
                 JOIN ar_invoice_state s ON s.invoice_state_id = a.invoice_state_id
                 JOIN cash_transactions ct ON ct.source_type = 'AR_RECEIPT' AND ct.source_id = a.receipt_id
                 WHERE DATE(COALESCE(
                      CASE
                        WHEN CAST(ct.payment_date AS CHAR) LIKE '0000-00-00%' THEN NULL
                        ELSE ct.payment_date
                      END,
                      ct.created_at
                    )) <= ?
                   AND UPPER(TRIM(COALESCE(ct.status, ''))) <> 'CANCELLED'
                   AND s.invoice_no IN (${ph(uniqueNos)})`;
      if (companyKey != null) { sql += ' AND (ct.company_key = ? OR ct.company_key IS NULL)'; params.push(companyKey); }
      sql += ' GROUP BY s.invoice_no';
      const rows = await this.accountsDs.query(sql, params);
      // Invoice IDs are resolved by the caller's invoice register after this query.
      for (const row of rows) (result as any).set(String(row.invoiceNo), Number(row.received ?? 0));
    }
    return result;
  }

  /** Credit-client invoices issued during the selected period (not cash receipts). */
  async creditClientSales(from: string, to: string, companyKey?: number) {
    const params: any[] = [from, to];
    let sql = `
      SELECT sh.sales_inv_id AS invoice_id, sh.sales_inv_no AS invoice_no,
             COALESCE(sh.invoice_date, sh.entry_date) AS invoice_date,
             sh.department_id, COALESCE(sh.final_total, 0) AS sale_amount,
             COALESCE(sh.tax_amount, 0) AS tax_amount,
             COALESCE(NULLIF(sh.final_amount, 0), COALESCE(sh.final_total,0) + COALESCE(sh.tax_amount,0)) AS invoice_total
      FROM sales_head sh
      WHERE UPPER(TRIM(COALESCE(sh.client_payment_mode,''))) <> 'CASH'
        AND DATE(COALESCE(sh.invoice_date, sh.entry_date)) BETWEEN ? AND ?
        AND UPPER(TRIM(COALESCE(sh.approval_status,''))) = 'APPROVED'`;
    if (companyKey != null) { sql += ` AND sh.company_key = ?`; params.push(companyKey); }
    sql += ` ORDER BY COALESCE(sh.invoice_date, sh.entry_date), sh.sales_inv_id`;
    return this.salesDs.query(sql, params);
  }

  /**
   * Expense-master allocation for employee claims and advances.
   * Returns each source document's line value by its canonical expense master name.
   */
  async hrmsExpenseMasterBreakdown(kind: 'ADVANCE' | 'CLAIM', ids: number[]) {
    if (!ids.length) return [];
    const db = `\`${this.hrmsDb}\``;
    const lineTable = kind === 'CLAIM' ? 'expense_line_item' : 'expense_advance_line_item';
    const fk = kind === 'CLAIM' ? 'expense_claim_id' : 'expense_advance_id';
    const amountExpr = kind === 'CLAIM'
      ? 'COALESCE(NULLIF(li.approved_amount_bif, 0), li.amount_bif, 0)'
      : 'COALESCE(li.amount, 0)';
    const fallbackName = kind === 'CLAIM'
      ? `COALESCE(NULLIF(TRIM(li.expense_name), ''), 'Unclassified Expense')`
      : `COALESCE(NULLIF(TRIM(li.expense_name), ''), NULLIF(TRIM(li.remark), ''), 'Unclassified Expense')`;
    const rows = await this.hrmsDataSource.query(
      `SELECT li.${fk} AS source_id,
              COALESCE(NULLIF(TRIM(em.expense_name), ''), ${fallbackName}) AS expense_name,
              COALESCE(li.expense_master_id, 0) AS expense_master_id,
              SUM(${amountExpr}) AS line_amount
       FROM ${db}.${lineTable} li
       LEFT JOIN ${db}.expense_master em ON em.expense_id = li.expense_master_id
       WHERE li.${fk} IN (${ph(ids)})
       GROUP BY li.${fk}, li.expense_master_id, expense_name
       ORDER BY expense_name`,
      ids,
    );
    return rows.map((r: any) => ({
      sourceId: Number(r.source_id),
      expenseMasterId: Number(r.expense_master_id ?? 0),
      expenseName: String(r.expense_name ?? 'Unclassified Expense'),
      lineAmount: Number(r.line_amount ?? 0),
    }));
  }

  /** HRMS expense details joined to paid cash-book source records. */
  async hrmsExpenseDetails(kind: 'ADVANCE' | 'CLAIM', ids: number[]) {
    if (!ids.length) return [];
    const db = `\`${this.hrmsDb}\``;
    const table = kind === 'CLAIM' ? 'expense_claim' : 'expense_advance_request';
    const idColumn = kind === 'CLAIM' ? 'id' : 'id';
    const lineTable = kind === 'CLAIM' ? 'expense_line_item' : 'expense_advance_line_item';
    const fk = kind === 'CLAIM' ? 'expense_claim_id' : 'expense_advance_id';
    const lineName = kind === 'CLAIM'
      ? `COALESCE(NULLIF(TRIM(li.expense_name),''), NULLIF(TRIM(li.expense_category),''), NULLIF(TRIM(li.description),''))`
      : `COALESCE(NULLIF(TRIM(li.expense_name),''), NULLIF(TRIM(li.remark),''))`;
    const lineDesc = kind === 'CLAIM' ? `li.description` : `li.remark`;
    const schemaRows = await this.hrmsDataSource.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
      [this.hrmsDb, table],
    );
    const columns = new Set(schemaRows.map((r: any) => String(r.COLUMN_NAME ?? r.column_name).toLowerCase()));
    const approverCol = ['approved_by','approver_id','approved_by_user_id'].find((c) => columns.has(c));
    const approvedBy = approverCol ? `r.\`${approverCol}\`` : `NULL`;
    const rows = await this.hrmsDataSource.query(
      `SELECT r.id, ${approvedBy} AS approved_by,
              GROUP_CONCAT(DISTINCT ${lineName} ORDER BY li.id SEPARATOR ', ') AS expense_name,
              GROUP_CONCAT(DISTINCT NULLIF(TRIM(${lineDesc}), '') ORDER BY li.id SEPARATOR '; ') AS expense_description
       FROM ${db}.${table} r
       LEFT JOIN ${db}.${lineTable} li ON li.${fk} = r.${idColumn}
       WHERE r.id IN (${ph(ids)}) GROUP BY r.id`, ids,
    );
    const keys: number[] = rows
      .map((r: any) => String(r.approved_by ?? '').trim())
      .filter((v: string) => /^\d+$/.test(v))
      .map((v: string) => Number(v));
    const uniqueKeys: number[] = Array.from(new Set<number>(keys));
    const names = await fetchUserNames(this.usersDs, uniqueKeys);
    return rows.map((r: any) => ({ ...r, approved_by: /^\d+$/.test(String(r.approved_by ?? '').trim()) ? names.get(Number(r.approved_by)) ?? String(r.approved_by) : r.approved_by }));
  }

  async hrmsExpenseAttachments(kind: 'ADVANCE' | 'CLAIM', ids: number[]) {
    if (!ids.length) return [];
    const categories = kind === 'CLAIM' ? ['EXPENSE_CLAIM'] : ['EXPENSE_ADVANCE'];
    const lineTable = kind === 'CLAIM' ? 'expense_line_item' : 'expense_advance_line_item';
    const fk = kind === 'CLAIM' ? 'expense_claim_id' : 'expense_advance_id';
    const rows = await this.usersDs.query(
      `SELECT d.document_key, d.document_name, d.transaction_key,
              COALESCE(li.${fk}, d.transaction_key) AS expense_id
       FROM \`${this.userDb}\`.documents d
       JOIN \`${this.userDb}\`.document_category dc ON dc.category_key = d.doc_category_key
       LEFT JOIN \`${this.hrmsDb}\`.${lineTable} li ON li.id = d.transaction_key
       WHERE dc.doc_category = ? AND (d.transaction_key IN (${ph(ids)}) OR li.${fk} IN (${ph(ids)}))
       ORDER BY d.document_key`, [categories[0], ...ids, ...ids],
    );
    return rows;
  }

  /**
   * Credit notes (sales returns) per department and client payment mode (Sales DB).
   * ASSUMPTION: table `sales_return_head(return_amount, return_date, sales_inv_id)` joined to sales_head.
   * Adjust here if your schema differs; failures are reported to the UI as a warning.
   */
  async creditNotes(from: string, to: string, companyKey?: number) {
    const params: any[] = [from, to];
    let sql = `
      SELECT
        COALESCE(cn.department_key, sh.department_id, 0) AS department_id,
        UPPER(TRIM(COALESCE(sh.client_payment_mode, 'CREDIT'))) AS pay_mode,
        COALESCE(NULLIF(cn.final_amount, 0),
                 COALESCE(cn.total_amount, 0) + COALESCE(cn.tax_amount, 0) - COALESCE(cn.discount_amount, 0),
                 0) AS amount
      FROM credit_note cn
      LEFT JOIN sales_head sh ON sh.sales_inv_id = cn.sales_invoice_id
      WHERE DATE(cn.credit_note_date) BETWEEN ? AND ?`;
    if (companyKey != null) {
      sql += ` AND cn.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` ORDER BY cn.credit_note_date, cn.credit_note_id`;
    const rows = await this.salesDs.query(sql, params);
    return rows.map((r: any) => ({
      departmentId: r.department_id != null ? Number(r.department_id) : 0,
      isCash: String(r.pay_mode ?? '').trim().toUpperCase() === 'CASH',
      amount: Number(r.amount ?? 0),
    }));
  }

  /** Resolve journal IDs for transaction rows whose cash_transactions row predates journal linkage. */
  async linkedTransactionJournalIds(rows: Array<{ id: number; source_type: string; source_id: number }>) {
    const out = new Map<number, number>();
    if (!rows.length) return out;
    const transactionIds = [...new Set(rows.map((r) => Number(r.id)).filter((v) => v > 0))];
    const arIds = [...new Set(rows.filter((r) => r.source_type === 'AR_RECEIPT').map((r) => Number(r.source_id)).filter((v) => v > 0))];
    if (transactionIds.length) {
      try {
        const refunds = await this.accountsDs.query(
          `SELECT cash_transaction_id, payment_journal_entry_id
             FROM sales_credit_note_refunds
            WHERE cash_transaction_id IN (${ph(transactionIds)})
              AND payment_journal_entry_id IS NOT NULL`,
          transactionIds,
        );
        for (const row of refunds) out.set(Number(row.cash_transaction_id), Number(row.payment_journal_entry_id));
      } catch { /* Some deployments do not have the refund table. */ }
    }
    if (arIds.length) {
      try {
        const receipts = await this.accountsDs.query(
          `SELECT receipt_id, gl_journal_entry_id
             FROM ar_receipts
            WHERE receipt_id IN (${ph(arIds)})
              AND gl_journal_entry_id IS NOT NULL`,
          arIds,
        );
        const byReceipt = new Map<number, number>(
          receipts.map((r: any) => [Number(r.receipt_id), Number(r.gl_journal_entry_id)]),
        );
        for (const row of rows) {
          if (row.source_type === 'AR_RECEIPT' && byReceipt.has(Number(row.source_id))) {
            out.set(Number(row.id), byReceipt.get(Number(row.source_id))!);
          }
        }
      } catch { /* Legacy AR schemas may not have GL linkage. */ }
    }
    return out;
  }

  /**
   * Resolve STI payment transactions into one report row per cash transaction.
   * Grouped payments resolve source_id -> group_id -> STI invoice IDs.
   * Legacy payments without an STIC group reference resolve source_id directly
   * to sti_invoice.sti_invoice.
   */
  async stiExpenseDetailsForTransactions(
    transactions: Array<{ source_id: number; source_ref: string | null }>,
  ): Promise<Map<number, { groupNo: string | null; invoices: any[] }>> {
    const result = new Map<number, { groupNo: string | null; invoices: any[] }>();
    if (!transactions.length) return result;

    const grouped = transactions.filter((t) => String(t.source_ref ?? '').trim().startsWith('STIC-'));
    const legacy = transactions.filter((t) => !String(t.source_ref ?? '').trim().startsWith('STIC-'));
    const groupIds = [...new Set(grouped.map((t) => Number(t.source_id)).filter((n) => n > 0))];
    const legacyIds = [...new Set(legacy.map((t) => Number(t.source_id)).filter((n) => n > 0))];

    const [groups, groupItems] = groupIds.length
      ? await Promise.all([
          this.accountsDs.query(
            `SELECT id, group_no FROM sti_cashier_payment_groups WHERE id IN (${ph(groupIds)})`,
            groupIds,
          ),
          this.accountsDs.query(
            `SELECT group_id, sales_sti_invoice_id, sti_invoice_no
               FROM sti_cashier_payment_group_items
              WHERE group_id IN (${ph(groupIds)}) ORDER BY group_id, id`,
            groupIds,
          ),
        ])
      : [[], []];

    const groupNoById = new Map<number, string>(
      groups.map((g: any) => [Number(g.id), String(g.group_no ?? '')]),
    );
    const invoiceIdsByGroup = new Map<number, number[]>();
    for (const item of groupItems) {
      const groupId = Number(item.group_id);
      const invoiceId = Number(item.sales_sti_invoice_id);
      if (!invoiceId) continue;
      invoiceIdsByGroup.set(groupId, [...(invoiceIdsByGroup.get(groupId) ?? []), invoiceId]);
    }

    const allInvoiceIds = [...new Set([
      ...groupItems.map((item: any) => Number(item.sales_sti_invoice_id)).filter((n: number) => n > 0),
      ...legacyIds,
    ])];

    const [salesRows, accountRows] = allInvoiceIds.length
      ? await Promise.all([
          this.salesDs.query(
            `SELECT si.sti_invoice AS id, si.sti_inv_no AS expense_no,
                    si.sales_inv_id AS sales_invoice_id, sh.sales_inv_no AS sales_invoice_no,
                    si.commission_amt AS source_original_amount, si.r1, si.r2
               FROM sti_invoice si
               LEFT JOIN sales_head sh ON sh.sales_inv_id = si.sales_inv_id
              WHERE si.sti_invoice IN (${ph(allInvoiceIds)})`,
            allInvoiceIds,
          ),
          this.accountsDs.query(
            `SELECT expense_id, expense_amount, posted_amount, remaining_amount,
                    remarks, receipt_no, voucher_number, accounting_status,
                    accounting_narration, journal_entry_id, paid_by_name
               FROM sti_expense_details WHERE expense_id IN (${ph(allInvoiceIds)})`,
            allInvoiceIds,
          ).catch(() => []),
        ])
      : [[], []];

    const accounts = new Map<number, any>(accountRows.map((a: any) => [Number(a.expense_id), a]));
    const detailsByInvoice = new Map<number, any>();
    for (const row of salesRows) {
      const a = accounts.get(Number(row.id)) ?? {};
      detailsByInvoice.set(Number(row.id), {
        id: Number(row.id),
        expenseNo: row.expense_no ?? null,
        salesInvoiceId: row.sales_invoice_id == null ? null : Number(row.sales_invoice_id),
        salesInvoiceNo: row.sales_invoice_no ?? null,
        originalAmount: Number(a.expense_amount ?? row.source_original_amount ?? 0),
        sourceOriginalAmount: Number(row.source_original_amount ?? 0),
        postedAmount: Number(a.posted_amount ?? 0),
        remainingAmount: Number(a.remaining_amount ?? 0),
        r1: row.r1 ?? null,
        r2: row.r2 ?? null,
        remarks: a.remarks ?? null,
        receiptNo: a.receipt_no ?? null,
        voucherNumber: a.voucher_number ?? null,
        accountingStatus: a.accounting_status ?? null,
        accountingNarration: a.accounting_narration ?? null,
        journalEntryId: a.journal_entry_id == null ? null : Number(a.journal_entry_id),
        paidByName: a.paid_by_name ?? null,
      });
    }

    for (const transaction of grouped) {
      const groupId = Number(transaction.source_id);
      const invoiceIds = invoiceIdsByGroup.get(groupId) ?? [];
      result.set(groupId, {
        groupNo: groupNoById.get(groupId) || String(transaction.source_ref ?? ''),
        invoices: invoiceIds.map((id) => detailsByInvoice.get(id)).filter(Boolean),
      });
    }
    for (const id of legacyIds) {
      const detail = detailsByInvoice.get(id);
      if (detail) result.set(id, { groupNo: null, invoices: [detail] });
    }
    return result;
  }

  /** STI approver (sti_invoice.pending_by, same rule as the voucher print). */
  async stiApprovers(expenseIds: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    if (!expenseIds.length) return out;
    const rows = await this.salesDs.query(
      `SELECT sti_invoice AS id, pending_by FROM sti_invoice
       WHERE sti_invoice IN (${ph(expenseIds)}) AND UPPER(TRIM(approval_status)) = 'APPROVED'`, expenseIds);
    const keys: number[] = [];
    for (const r of rows) {
      const raw = String(r.pending_by ?? '').trim();
      if (!raw) continue;
      if (/^\d+$/.test(raw)) keys.push(Number(raw));
    }
    const names = await fetchUserNames(this.usersDs, [...new Set(keys)]);
    for (const r of rows) {
      const raw = String(r.pending_by ?? '').trim();
      if (!raw) continue;
      out.set(Number(r.id), /^\d+$/.test(raw) ? names.get(Number(raw)) ?? `User #${raw}` : raw);
    }
    return out;
  }

  /** Purchase expenses that have a bill attached (Users DB documents). */
  async expensesWithBills(expenseIds: number[]): Promise<Set<number>> {
    const out = new Set<number>();
    if (!expenseIds.length) return out;
    const rows = await this.usersDs.query(
      `SELECT DISTINCT d.transaction_key
       FROM \`${this.userDb}\`.documents d
       JOIN \`${this.userDb}\`.document_category dc ON dc.category_key = d.doc_category_key
       WHERE dc.doc_category = 'PURCHASE_EXPENSE_DOCUMENT' AND d.transaction_key IN (${ph(expenseIds)})`, expenseIds);
    for (const r of rows) out.add(Number(r.transaction_key));
    return out;
  }
}