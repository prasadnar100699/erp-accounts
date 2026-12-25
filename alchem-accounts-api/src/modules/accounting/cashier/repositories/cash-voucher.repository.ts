// src/modules/accounting/cashier/repositories/cash-voucher.repository.ts
//
// Aggregates cash payment / receive candidates from Accounts + Inventory DBs
// into a single list for Cash Desk. Prefer this over importing Payables services
// to avoid circular module deps (Payables already imports CashierModule).
//
// RULE: every SQL statement here touches ONE database connection only.
// Cross-database data is merged in JavaScript.
//
// NOTE: cash_transactions no longer stores payee_name / payee_key. Party names
// come from the source records (supplier, client, DMC purpose).

import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, Repository } from 'typeorm';

import { StiInvoice } from '../../integration/entities/sti-invoice.entity';
import { SalesHead } from '../../integration/entities/sales-head.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { ClientContactDetails } from '../../integration/entities/client-contact-details.entity';
import { formatDatabaseDateOnly } from '../../../../common/date/date-only.util';
import {
  CashVoucherAttachmentDto,
  CashSourceType,
  CashStatus,
  CashVoucherItemDto,
  DEPARTMENT_BY_SOURCE,
  PURCHASE_EXPENSE_DOC_CATEGORY,
  SOURCE_LABEL,
  CashVoucherListSummary,
} from '../dto/cash-voucher.dto';
import {
  CashSalesRepository,
  type CashInvoiceListQuery,
  type CashInvoiceNames,
} from './cash-sales.repository';
import { fetchUserNames } from '../../../../common/utils/user-key.util';

@Injectable()
export class CashVoucherRepository {
  private readonly logger = new Logger(CashVoucherRepository.name);
  private readonly inventoryDb =
    process.env.INVENTORY_DB_NAME?.trim() || 'alchem_inventory';
  private readonly userDb =
    process.env.USER_DB_NAME?.trim() || 'alchem_user_service';
  private readonly hrmsDb =
    process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
    @InjectRepository(StiInvoice, 'sales') private readonly stiRepo: Repository<StiInvoice>,
    private readonly cashSalesRepo: CashSalesRepository,
  ) {}

  // ─────────────────────────────────────────────────────────────
  // CASH PAYMENTS (OUT)
  // ─────────────────────────────────────────────────────────────

  /**
   * All SI commission expenses that are still unpaid (Sales DB) and not yet
   * confirmed in sti_expense_details, plus already-confirmed (PAID) rows.
   */
  async findSiExpensePaymentRows(
    companyKey?: number,
  ): Promise<CashVoucherItemDto[]> {
    // Paid snapshots from Accounts DB
    const paidSql = `
      SELECT
        sed.expense_id AS source_id,
        sed.expense_no AS voucher_no,
        sed.sales_invoice_no AS sales_invoice_no,
        COALESCE(sed.client_name, '') AS party,
        COALESCE(sed.contact_person_name, '') AS contact_person,
        sed.expense_amount AS amount,
        sed.expense_type AS expense_type,
        DATE(COALESCE(sed.payment_date, sed.created_at)) AS voucher_date,
        sed.paid_by_name AS prepared_by,
        sed.receipt_no AS receipt_no,
        sed.remarks AS remarks,
        sed.created_at
      FROM sti_expense_details sed
      WHERE sed.payment_status = 'PAID'
      ORDER BY sed.created_at DESC
    `;

    let pending: any[] = [];
    let paid: any[] = [];

    // Pending: Sales DB via entities, confirmed IDs from Accounts DB
    try {
      const confirmed = await this.accountsDs.query(
        `SELECT expense_id FROM sti_expense_details WHERE payment_status = 'PAID'`,
      );
      const confirmedIds = new Set<number>(
        (confirmed as any[]).map((r) => Number(r.expense_id)),
      );

      const raw = await this.stiRepo
        .createQueryBuilder('sti')
        .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
        .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
        .leftJoin(
          ClientContactDetails,
          'ccd',
          'ccd.contactId = sti.contactPersonId',
        )
        .where('sh.approvalStatus = :a', { a: 'APPROVED' })
        .andWhere(
          new Brackets((q) =>
            q
              .where('sti.invoiceStatus = :u', { u: 'UNPAID' })
              .orWhere('sti.invoiceStatus IS NULL'),
          ),
        )
        .select([
          'sti.id AS source_id',
          'sti.stiInvNo AS voucher_no',
          'sh.salesInvNo AS sales_invoice_no',
          'cm.clientName AS party',
          'ccd.contactName AS contact_person',
          'sti.commissionAmt AS amount',
          'sti.invoiceType AS expense_type',
          'sh.invoiceDate AS voucher_date',
          'sti.createdDate AS created_at',
          'sti.r1 AS r1',
          'sti.r2 AS r2',
        ])
        .orderBy('sti.createdDate', 'DESC')
        .getRawMany();

      pending = raw.filter((r) => !confirmedIds.has(Number(r.source_id)));
    } catch (e) {
      this.logger.error(
        `SI pending fetch failed: ${(e as Error).message}`,
        (e as Error).stack,
      );
    }

    try {
      paid = await this.accountsDs.query(paidSql);
    } catch (e) {
      this.logger.error(
        `SI paid fetch failed: ${(e as Error).message}`,
        (e as Error).stack,
      );
    }

    const rows: CashVoucherItemDto[] = [];

    for (const r of pending) {
      const id = Number(r.source_id);
      rows.push(
        this.baseItem({
          sourceType: 'SI_EXPENSE',
          sourceId: id,
          direction: 'PAYMENT',
          voucherNo: String(r.voucher_no ?? `SI-${id}`),
          date: this.toYmd(r.voucher_date ?? r.created_at),
          amount: Number(r.amount ?? 0),
          currency: 'BIF',
          party: String(r.party ?? ''),
          status: 'UNPAID',
          preparedBy: null,
          approvedBy: null,
          salesInvoiceNo: r.sales_invoice_no ?? null,
          contactPerson: r.contact_person ?? null,
          remarks: null,
        }),
      );
    }

    for (const r of paid) {
      const id = Number(r.source_id);
      rows.push(
        this.baseItem({
          sourceType: 'SI_EXPENSE',
          sourceId: id,
          direction: 'PAYMENT',
          voucherNo: String(r.voucher_no ?? `SI-${id}`),
          date: this.toYmd(r.voucher_date ?? r.created_at),
          amount: Number(r.amount ?? 0),
          currency: 'BIF',
          party: String(r.party ?? ''),
          status: 'PAID',
          preparedBy: r.prepared_by ?? null,
          approvedBy: null,
          receiptNo: r.receipt_no ?? null,
          salesInvoiceNo: r.sales_invoice_no ?? null,
          contactPerson: r.contact_person ?? null,
          remarks: r.remarks ?? null,
        }),
      );
    }

    return rows;
  }

  /**
   * Purchase expenses with payment_method = CASH.
   *   Step 1 (Inventory DB): all CASH expenses (+ supplier name, currency code)
   *   Step 2 (Accounts DB):  payments + cash_transactions for those expenses
   *   Step 2b (Accounts DB): expense voucher numbers (purchase_expense_accounting)
   *   Step 2c (Users DB):    attached bills
   *   Step 3: merge in JS. Payment row exists -> PAID, otherwise UNPAID.
   *
   * Voucher No = purchase_expense_accounting.expense_voucher_number.
   * If the expense has not been booked yet, falls back to the invoice number,
   * then to PE-<expense_id>.
   *
   * Note: UNPAID rows carry the expense's own currency (e.g. USD) and amount;
   * PAID rows carry the local (BIF) amount recorded at payment time.
   */
  async findPurchaseExpensePaymentRows(
    companyKey?: number,
  ): Promise<CashVoucherItemDto[]> {
    const inv = this.inventoryDb;
    const userDb = this.userDb;

    // 1) Inventory DB only
    // 1) Inventory DB only: resolve container_no from pe.container_no first,
    //    fallback to shipment_details matched by ci_keys or supplier_invoice_number
    let sql = `
      SELECT
        pe.expense_id AS source_id,
        pe.user_id AS created_by,
        COALESCE(
          NULLIF(TRIM(sd.container_number), ''),
          (
            SELECT GROUP_CONCAT(DISTINCT TRIM(sd2.container_number) SEPARATOR ', ')
            FROM ${inv}.shipment_details sd2
            WHERE IFNULL(sd2.is_delete, 0) = 0
              AND TRIM(IFNULL(sd2.container_number, '')) <> ''
              AND TRIM(IFNULL(pe.invoice_number, '')) <> ''
              AND EXISTS (
                SELECT 1
                FROM ${inv}.commercial_invoice ci
                WHERE FIND_IN_SET(ci.commercial_invoice_key, REPLACE(pe.invoice_number, ' ', ''))
                  AND FIND_IN_SET(ci.commercial_invoice_key, REPLACE(sd2.ci_keys, ' ', ''))
              )
          ),
          NULLIF(TRIM(pe.container_no), '')
        ) AS container_no,
        pe.invoice_number AS raw_invoice_numbers,
        COALESCE(NULLIF(pe.invoice_or_voucher_number, ''), CONCAT('PE-', pe.expense_id)) AS fallback_voucher_no,
        pe.date AS invoice_date,
        pe.amount AS amount,
        COALESCE(cm.currency_code, 'BIF') AS currency_code,
        pe.account_type AS account_type,
        sa.name AS account_name,
        (
          SELECT GROUP_CONCAT(lp.parameter_details
                              ORDER BY lp.landing_price_key SEPARATOR ', ')
          FROM ${inv}.landing_price_param lp
          WHERE FIND_IN_SET(lp.landing_price_key, REPLACE(pe.parameter_keys, ' ', ''))
        ) AS parameter_names,
        pe.remarks AS pe_remarks,
        pe.company_key
      FROM ${inv}.purchase_expense pe
      LEFT JOIN ${inv}.shipment_details sd
        ON sd.shipment_details_key = CAST(NULLIF(TRIM(pe.container_no), '') AS UNSIGNED)
       AND IFNULL(sd.is_delete, 0) = 0
      LEFT JOIN ${inv}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
       AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE CAST(IFNULL(pe.reflect_in_account, 0) AS UNSIGNED) = 1
        AND UPPER(TRIM(IFNULL(pe.payment_method, ''))) = 'CASH'
        AND (pe.active = 1 OR pe.active IS NULL)
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND pe.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` ORDER BY pe.date DESC, pe.expense_id DESC`;

    let expenses: any[] = [];
    try {
      expenses = await this.inventoryDs.query(sql, params);
    } catch (e) {
      this.logger.error(
        `PE cash fetch failed: ${(e as Error).message}`,
        (e as Error).stack,
      );
      return [];
    }
    if (!expenses.length) return [];

    const userKeys = [
      ...new Set(
        expenses
          .map((e) => Number(e.created_by))
          .filter((id) => Number.isSafeInteger(id) && id > 0),
      ),
    ];
    const userNames = await fetchUserNames(this.usersDs, userKeys);

    // 2) Accounts DB only
    const ids = expenses.map((e) => Number(e.source_id));
    const ph = ids.map(() => '?').join(',');
    let payRows: any[] = [];
    try {
      payRows = await this.accountsDs.query(
        `
        SELECT
          pep.id AS payment_id,
          pep.expense_id,
          pep.local_amount,
          pep.local_currency,
          pep.narration AS pay_narration,
          pep.created_at AS paid_at,
          ct.id AS cash_transaction_id,
          ct.payment_date AS cash_payment_date,
          ct.paid_by
        FROM purchase_expense_payments pep
        LEFT JOIN cash_transactions ct
          ON ct.purchase_expense_payment_id = pep.id
        WHERE pep.expense_id IN (${ph})
        ORDER BY pep.id DESC
        `,
        ids,
      );
    } catch (e) {
      this.logger.error(
        `PE payments fetch failed: ${(e as Error).message}`,
        (e as Error).stack,
      );
    }

    // 2b) Accounts DB only: expense voucher numbers
    const voucherMap = new Map<number, string>();
    try {
      const accRows = await this.accountsDs.query(
        `
        SELECT expense_id, expense_voucher_number
        FROM purchase_expense_accounting
        WHERE expense_id IN (${ph})
          AND expense_voucher_number IS NOT NULL
          AND TRIM(expense_voucher_number) <> ''
        `,
        ids,
      );
      for (const a of accRows) {
        voucherMap.set(
          Number(a.expense_id),
          String(a.expense_voucher_number).trim(),
        );
      }
    } catch (e) {
      this.logger.error(
        `PE voucher number fetch failed: ${(e as Error).message}`,
        (e as Error).stack,
      );
    }

    // 2c) Users DB only: attached bills
    const attachmentMap = await this.findPurchaseExpenseAttachments(ids);

    const payMap = new Map<number, any>();
    for (const p of payRows) {
      const k = Number(p.expense_id);
      if (!payMap.has(k)) payMap.set(k, p); // newest payment wins
    }

    // 3) Merge
    return expenses.map((e) => {
      const id = Number(e.source_id);
      const p = payMap.get(id);
      const paid = !!p;
      const status: CashStatus = paid ? 'PAID' : 'UNPAID';

      // Account Type | Account Name | Parameter(s)
      const party = [e.account_type, e.account_name, e.parameter_names]
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
        .join(' | ');
      const createdBy = Number(e.created_by);

      // Accounting voucher no first, then invoice no, then PE-<id>
      const containerNo = e.container_no ? String(e.container_no).trim() : null;
      const voucherNo =
        containerNo ||
        voucherMap.get(id) ||
        String(e.fallback_voucher_no ?? `PE-${id}`);

      const attachments = attachmentMap.get(id) ?? [];

      return this.baseItem({
        sourceType: 'PURCHASE_EXPENSE',
        sourceId: id,
        direction: 'PAYMENT',
        voucherNo,
        containerNo,
        date: this.toYmd(
          paid
            ? p.cash_payment_date || p.paid_at || e.invoice_date
            : e.invoice_date,
        ),
        amount: Number(
          paid && p.local_amount != null ? p.local_amount : (e.amount ?? 0),
        ),
        currency: String(
          paid ? p.local_currency || e.currency_code : e.currency_code,
        ).toUpperCase(),
        party,
        status,
        preparedBy:
          Number.isSafeInteger(createdBy) && createdBy > 0
            ? userNames.get(createdBy) ?? `User #${createdBy}`
            : null,
        approvedBy: null,
        paymentId: p?.payment_id != null ? Number(p.payment_id) : null,
        cashTransactionId:
          p?.cash_transaction_id != null ? Number(p.cash_transaction_id) : null,
        remarks: p?.pay_narration || e.pe_remarks || null,
        attachmentUrl: attachments[0]?.downloadUrl ?? null,
        attachments,
      });
    });
  }

  /** Bills attached to purchase expenses (Users DB). Key = expense_id. */
  private async findPurchaseExpenseAttachments(
    expenseIds: number[],
  ): Promise<Map<number, CashVoucherAttachmentDto[]>> {
    const result = new Map<number, CashVoucherAttachmentDto[]>();
    if (!expenseIds.length) return result;

    const placeholders = expenseIds.map(() => '?').join(',');
    const rows = await this.usersDs.query(
      `
      SELECT
        d.document_key,
        d.document_name,
        d.transaction_key
      FROM \`${this.userDb}\`.documents d
      INNER JOIN \`${this.userDb}\`.document_category dc
        ON dc.category_key = d.doc_category_key
      WHERE dc.doc_category = ?
        AND d.transaction_key IN (${placeholders})
      ORDER BY d.document_key ASC
      `,
      [PURCHASE_EXPENSE_DOC_CATEGORY, ...expenseIds],
    );

    for (const row of rows) {
      const expenseId = Number(row.transaction_key);
      const documentKey = Number(row.document_key);
      if (
        !Number.isSafeInteger(expenseId) ||
        !Number.isSafeInteger(documentKey)
      ) {
        continue;
      }

      const attachments = result.get(expenseId) ?? [];
      attachments.push({
        documentKey,
        fileName: String(row.document_name ?? `document-${documentKey}`),
        downloadUrl: `/api/v1/cashier/attachments/${documentKey}/download`,
      });
      result.set(expenseId, attachments);
    }

    this.logger.log(
      `Purchase expense attachments: ${rows.length} documents matched`,
    );
    return result;
  }

  /**
   * DMC rows with mode_of_payment = CASH.
   *   Step 1 (Inventory DB): cash DMCs
   *   Step 2 (Accounts DB):  dmc_accounting + cash_transactions
   *   Step 3: merge by dmc id
   */
  async findDmcPaymentRows(companyKey?: number): Promise<CashVoucherItemDto[]> {
    const inv = this.inventoryDb;

    // 1) Inventory DB only
    // 1) Inventory DB only
    let sql = `
      SELECT
        dmc.dmcid AS source_id,
        dmc.dmc_number AS voucher_no,
        dmc.dmc_date,
        dmc.total_amount AS amount,
        dmc.payment_purpose,
        dmc.voucher_number AS inventory_voucher,
        dmc.company_key,
        (
          SELECT GROUP_CONCAT(DISTINCT TRIM(sd.container_number) SEPARATOR ', ')
          FROM ${inv}.shipment_details sd
          WHERE IFNULL(sd.is_delete, 0) = 0
            AND TRIM(IFNULL(sd.container_number, '')) <> ''
            AND dmc.invoice_key IS NOT NULL
            AND FIND_IN_SET(dmc.invoice_key, REPLACE(sd.ci_keys, ' ', ''))
        ) AS container_no
      FROM ${inv}.dmc dmc
      WHERE UPPER(TRIM(IFNULL(dmc.mode_of_payment, ''))) = 'CASH'
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND dmc.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` ORDER BY dmc.dmc_date DESC, dmc.dmcid DESC`;

    let dmcs: any[] = [];
    try {
      dmcs = await this.inventoryDs.query(sql, params);
    } catch (e) {
      this.logger.error(
        `DMC cash fetch failed: ${(e as Error).message}`,
        (e as Error).stack,
      );
      return [];
    }
    if (!dmcs.length) return [];

    // 2) Accounts DB only
    const ids = dmcs.map((d) => Number(d.source_id));
    const ph = ids.map(() => '?').join(',');

    let accRows: any[] = [];
    let cashRows: any[] = [];
    try {
      accRows = await this.accountsDs.query(
        `
        SELECT dmc_id, payment_id, allocation_journal_entry_id
        FROM dmc_accounting
        WHERE dmc_id IN (${ph})
        `,
        ids,
      );
    } catch (e) {
      this.logger.error(`DMC accounting fetch failed: ${(e as Error).message}`);
    }
    try {
      cashRows = await this.accountsDs.query(
        `
        SELECT id, source_id, payment_date, paid_by, narration
        FROM cash_transactions
        WHERE source_type = 'DMC'
          AND source_id IN (${ph})
          AND IFNULL(status, '') <> 'CANCELLED'
        ORDER BY id DESC
        `,
        ids,
      );
    } catch (e) {
      this.logger.error(`DMC cash book fetch failed: ${(e as Error).message}`);
    }

    // 2) Accounts DB: keep ONLY records whose expense Journal Voucher is already created
    const accMap = new Map<number, any>();
    for (const a of accRows) accMap.set(Number(a.dmc_id), a);
    const cashMap = new Map<number, any>();
    for (const c of cashRows) {
      const k = Number(c.source_id);
      if (!cashMap.has(k)) cashMap.set(k, c); // newest wins
    }

    // 3) Merge
    return dmcs.map((d) => {
      const id = Number(d.source_id);
      const acc = accMap.get(id);
      const cash = cashMap.get(id);
      const paid =
        !!cash || acc?.payment_id != null || acc?.allocation_journal_entry_id != null;
      const containerNo = d.container_no ? String(d.container_no).trim() : null;

      return this.baseItem({
        sourceType: 'DMC',
        sourceId: id,
        direction: 'PAYMENT',
        voucherNo: containerNo || String(d.voucher_no || d.inventory_voucher || `DMC-${id}`),
        containerNo,
        date: this.toYmd(paid ? cash?.payment_date || d.dmc_date : d.dmc_date),
        amount: Number(d.amount ?? 0),
        currency: 'BIF',
        party: String(d.payment_purpose || 'DMC'),
        status: paid ? 'PAID' : 'UNPAID',
        preparedBy: null,
        approvedBy: null,
        paymentId: acc?.payment_id != null ? Number(acc.payment_id) : null,
        cashTransactionId: cash?.id != null ? Number(cash.id) : null,
        remarks: cash?.narration || d.payment_purpose || null,
      });
    });
  }


    // ─────────────────────────────────────────────────────────────
  // EMPLOYEE EXPENSES paid in cash (all lines payment_mode = CASH)
  // ─────────────────────────────────────────────────────────────

  private employeeCashSql(kind: 'ADVANCE' | 'CLAIM', companyKey?: number, id?: number) {
    const h = `\`${this.hrmsDb}\``;
    const u = `\`${this.userDb}\``;
    const params: any[] = [];

    let sql: string;
    if (kind === 'ADVANCE') {
      sql = `
        SELECT
          r.id AS source_id,
          r.advance_id AS ref_no,
          r.date_of_creation AS doc_date,
          COALESCE(r.approved_amount, r.expense_amount, 0) AS amount,
          UPPER(COALESCE(NULLIF(TRIM(r.currency), ''), 'BIF')) AS currency_code,
          r.company_key,
          r.employee_id,
          CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name,
          l.expense_names,
          r.description AS purpose,
          r.payment_status
        FROM ${h}.expense_advance_request r
        JOIN (
          SELECT
            li.expense_advance_id,
            GROUP_CONCAT(DISTINCT
              CASE WHEN m.expense_id IS NOT NULL THEN m.expense_name
                   ELSE NULLIF(TRIM(li.expense_name), '') END
              ORDER BY li.id SEPARATOR ', ') AS expense_names
          FROM ${h}.expense_advance_line_item li
          LEFT JOIN ${h}.expense_master m ON m.expense_id = li.expense_master_id
          GROUP BY li.expense_advance_id
          HAVING SUM(CASE WHEN UPPER(TRIM(COALESCE(li.payment_mode, ''))) = 'CASH' THEN 0 ELSE 1 END) = 0
        ) l ON l.expense_advance_id = r.id
        LEFT JOIN ${u}.users u ON u.user_key = r.employee_id
        WHERE (r.is_delete IS NULL OR (r.is_delete + 0) = 0)
          AND UPPER(TRIM(r.approval_status)) = 'APPROVED'
      `;
      if (companyKey != null) { sql += ` AND r.company_key = ?`; params.push(companyKey); }
      if (id != null) { sql += ` AND r.id = ?`; params.push(id); }
      sql += ` ORDER BY r.date_of_creation DESC, r.id DESC`;
    } else {
      sql = `
        SELECT
          c.id AS source_id,
          c.claim_no AS ref_no,
          c.claim_date AS doc_date,
          COALESCE(c.total_approved_amount, c.total_claim_amount, 0) AS amount,
          'BIF' AS currency_code,
          c.company_key,
          c.employee_id,
          CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name,
          COALESCE(l.expense_names, c.purpose) AS expense_names,
          c.purpose,
          c.payment_status
        FROM ${h}.expense_claim c
        JOIN (
          SELECT
            li.expense_claim_id,
            GROUP_CONCAT(DISTINCT
              CASE WHEN m.expense_id IS NOT NULL THEN m.expense_name
                   ELSE COALESCE(NULLIF(TRIM(li.expense_name), ''),
                                 NULLIF(TRIM(li.expense_category), ''),
                                 NULLIF(TRIM(li.description), '')) END
              ORDER BY li.id SEPARATOR ', ') AS expense_names
          FROM ${h}.expense_line_item li
          LEFT JOIN ${h}.expense_master m ON m.expense_id = li.expense_master_id
          GROUP BY li.expense_claim_id
          HAVING SUM(CASE WHEN UPPER(TRIM(COALESCE(li.payment_mode, ''))) = 'CASH' THEN 0 ELSE 1 END) = 0
        ) l ON l.expense_claim_id = c.id
        LEFT JOIN ${u}.users u ON u.user_key = c.employee_id
        WHERE (c.is_delete IS NULL OR (c.is_delete + 0) = 0)
          AND UPPER(TRIM(c.status)) = 'APPROVED'
      `;
      if (companyKey != null) { sql += ` AND c.company_key = ?`; params.push(companyKey); }
      if (id != null) { sql += ` AND c.id = ?`; params.push(id); }
      sql += ` ORDER BY c.claim_date DESC, c.id DESC`;
    }
    return { sql, params };
  }

  /** One approved cash-only employee expense from HRMS. Cashier confirmation does not require accounting records. */
  async findEmployeeCashSource(kind: 'ADVANCE' | 'CLAIM', id: number) {
    const { sql, params } = this.employeeCashSql(kind, undefined, id);
    const rows = await this.inventoryDs.query(sql, params);
    const r = rows?.[0];
    if (!r) return null;

    return {
      id: Number(r.source_id),
      refNo: String(r.ref_no ?? ''),
      employeeId: r.employee_id != null ? Number(r.employee_id) : null,
      employeeName: r.employee_name ?? null,
      expenseNames: r.expense_names ?? null,
      purpose: r.purpose ?? null,
      amount: Number(r.amount ?? 0),
      currency: String(r.currency_code || 'BIF').toUpperCase(),
      companyKey: r.company_key != null ? Number(r.company_key) : null,
      paymentStatus: String(r.payment_status ?? '').trim().toUpperCase(),
    };
  }

  /** All approved cash-only employee advances + claims, whether or not an expense JV exists yet. */
  async findEmployeeExpensePaymentRows(companyKey?: number): Promise<CashVoucherItemDto[]> {
    const out: CashVoucherItemDto[] = [];

    for (const kind of ['ADVANCE', 'CLAIM'] as const) {
      const sourceType: CashSourceType =
        kind === 'ADVANCE' ? 'EMPLOYEE_ADVANCE' : 'EMPLOYEE_CLAIM';

      // 1) HRMS only (all lines payment_mode = CASH and approved)
      let docs: any[] = [];
      try {
        const { sql, params } = this.employeeCashSql(kind, companyKey);
        docs = await this.inventoryDs.query(sql, params);
      } catch (e) {
        this.logger.error(
          `Employee ${kind} cash fetch failed: ${(e as Error).message}`,
          (e as Error).stack,
        );
        continue;
      }
      if (!docs.length) continue;

      const ids = docs.map((d) => Number(d.source_id));
      const ph = ids.map(() => '?').join(',');

      // 2) Accounting metadata is optional: approved HRMS expenses must reach Cashier
      // even before the expense JV has been created.
      const accMap = new Map<number, any>();
      try {
        const accRows = await this.accountsDs.query(
          `
          SELECT
            record_id,
            expense_journal_entry_id,
            expense_voucher_number,
            expense_booked_at,
            payment_id,
            payment_journal_entry_id,
            payment_voucher_number
          FROM employee_expense_accounting
          WHERE expense_kind = ?
            AND record_id IN (${ph})
          `,
          [kind, ...ids],
        );
        for (const a of accRows) {
          accMap.set(Number(a.record_id), a);
        }
      } catch (e) {
        this.logger.error(
          `Employee ${kind} accounting metadata fetch failed: ${(e as Error).message}`,
        );
        // Keep the approved HRMS rows visible; absent accounting metadata is not a reason to hide them.
      }

      // 3) Accounts DB: cash_transactions for any already-paid employee expenses
      const bookedList = docs.map((d) => Number(d.source_id));
      let cashRows: any[] = [];
      try {
        cashRows = await this.accountsDs.query(
          `
          SELECT id, source_id, payment_date, paid_by, narration, receiver_name, voucher_number
          FROM cash_transactions
          WHERE source_type = ?
            AND source_id IN (${bookedList.map(() => '?').join(',')})
            AND IFNULL(status, '') <> 'CANCELLED'
          ORDER BY id DESC
          `,
          [sourceType, ...bookedList],
        );
      } catch (e) {
        this.logger.error(
          `Employee ${kind} cash book fetch failed: ${(e as Error).message}`,
        );
      }
      const cashMap = new Map<number, any>();
      for (const c of cashRows) {
        const k = Number(c.source_id);
        if (!cashMap.has(k)) cashMap.set(k, c); // newest wins
      }

      // 4) Users DB only: cashier names
      const payerKeys = [
        ...new Set(
          cashRows
            .map((c) => Number(c.paid_by))
            .filter((n) => Number.isSafeInteger(n) && n > 0),
        ),
      ];
      const names = await fetchUserNames(this.usersDs, payerKeys);

      // 5) Merge
      for (const d of docs) {
        const id = Number(d.source_id);
        const acc = accMap.get(id);
        const cash = cashMap.get(id);
        const paid =
          String(d.payment_status ?? '').trim().toUpperCase() === 'PAID' ||
          !!cash ||
          acc?.payment_journal_entry_id != null;
        const party = [d.employee_name, d.expense_names]
          .map((v) => String(v ?? '').trim())
          .filter(Boolean)
          .join(' | ');
        const paidBy = Number(cash?.paid_by);

        const item = this.baseItem({
          sourceType,
          sourceId: id,
          direction: 'PAYMENT',
          voucherNo: String(
            d.ref_no || (kind === 'ADVANCE' ? `ADV-${id}` : `CLM-${id}`),
          ),
          date: this.toYmd(paid ? cash?.payment_date || d.doc_date : d.doc_date),
          amount: Number(d.amount ?? 0),
          currency: String(d.currency_code || 'BIF').toUpperCase(),
          party,
          status: paid ? 'PAID' : 'UNPAID',
          preparedBy:
            paid && Number.isSafeInteger(paidBy) && paidBy > 0
              ? (names.get(paidBy) ?? `User #${paidBy}`)
              : null,
          approvedBy: null,
          paymentId: acc?.payment_id != null ? Number(acc.payment_id) : null,
          cashTransactionId: cash?.id != null ? Number(cash.id) : null,
          receiptNo:
            acc?.payment_voucher_number ||
            cash?.voucher_number ||
            (cash?.id ? `CT-${cash.id}` : null),
          remarks: cash?.narration || d.purpose || null,
        });

        item.expenseJournalEntryId = acc?.expense_journal_entry_id != null
          ? Number(acc.expense_journal_entry_id) : null;
        item.expenseVoucherNumber = acc?.expense_voucher_number ?? null;
        item.expenseBookedAt = acc?.expense_booked_at
          ? this.toYmd(acc.expense_booked_at) : null;
        item.paymentJournalEntryId = acc?.payment_journal_entry_id != null
          ? Number(acc.payment_journal_entry_id) : null;
        item.paymentVoucherNumber = acc?.payment_voucher_number ?? null;
        item.purpose = d.purpose ?? null;

        out.push(item);
      }
    }

    return out;
  }

  /** Today's received Cash Sales totals grouped by the recorded payment mode. */
  async getCashSalesPaymentModeSummary(companyKey?: number, date?: string) {
    const paymentDate = date || new Date().toISOString().slice(0, 10);
    const params: any[] = [paymentDate];
    let companyFilter = '';
    if (companyKey != null) {
      companyFilter = ' AND ct.company_key = ?';
      params.push(companyKey);
    }

    const rows = await this.accountsDs.query(
      `SELECT
         UPPER(TRIM(COALESCE(pm.name, ''))) AS payment_mode,
         COALESCE(SUM(COALESCE(ct.local_amount, ct.amount)), 0) AS total_amount
       FROM cash_transactions ct
       LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id
       WHERE ct.direction = 'IN'
         AND ct.source_type = 'CASH_SALES_INVOICE'
         AND ct.status <> 'CANCELLED'
         AND DATE(ct.payment_date) = ?${companyFilter}
       GROUP BY UPPER(TRIM(COALESCE(pm.name, '')))` ,
      params,
    );

    const totals = new Map<string, number>();
    for (const row of rows) totals.set(String(row.payment_mode), Number(row.total_amount || 0));
    return {
      date: paymentDate,
      cashTotal: totals.get('CASH') ?? 0,
      ibbMPlusTotal: totals.get('IBB M PLUS') ?? 0,
    };
  }

  // ─────────────────────────────────────────────────────────────
  // CASH RECEIVES (IN)
  // ─────────────────────────────────────────────────────────────

  /**
   * Cash sales invoices awaiting or already received, with invoice details
   * resolved from the Sales DB.
   */
  async findCashSalesReceiveRows(
    companyKey?: number,
  ): Promise<CashVoucherItemDto[]> {
    // 1) Received: cash book rows (Accounts DB)
    let sql = `
      SELECT
        ct.id, ct.source_id, ct.source_ref, ct.source_type, ct.payment_date,
        COALESCE(ct.local_amount, ct.amount) AS amount,
        COALESCE(ct.currency_code, 'BIF') AS currency_code,
        ct.narration, ct.receiver_name, ct.paid_by, ct.voucher_number,
        ct.status, ct.company_key
      FROM cash_transactions ct
      WHERE ct.direction = 'IN'
        AND ct.status <> 'CANCELLED'
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND (ct.company_key = ? OR ct.company_key IS NULL)`;
      params.push(companyKey);
    }
    sql += ` ORDER BY ct.payment_date DESC, ct.id DESC`;

    let settled: any[] = [];
    try {
      settled = await this.accountsDs.query(sql, params);
    } catch (e) {
      this.logger.warn(`Cash receives fetch failed: ${(e as Error).message}`);
    }

    // 2) Client names for received rows (Sales DB)
    const settledInvoiceIds = settled
      .filter((r) => this.mapInSourceType(r.source_type) === 'CASH_SALES_INVOICE')
      .map((r) => Number(r.source_id));
    let names = new Map<number, CashInvoiceNames>();
    try {
      names = await this.cashSalesRepo.findNames([...new Set(settledInvoiceIds)]);
    } catch (e) {
      this.logger.warn(`Cash receive party lookup failed: ${(e as Error).message}`);
    }

    const rows: CashVoucherItemDto[] = settled.map((r) => {
      const sourceType = this.mapInSourceType(r.source_type);
      const id = Number(r.source_id ?? r.id);
      const n = names.get(id);
      return this.baseItem({
        sourceType,
        sourceId: id,
        direction: 'RECEIVE',
        voucherNo: String(r.voucher_number || r.source_ref || `CR-${r.id}`),
        date: this.toYmd(r.payment_date),
        amount: Number(r.amount ?? 0),
        currency: String(r.currency_code || 'BIF').toUpperCase(),
        party: n?.clientName ?? '',
        status: 'RECEIVED',
        preparedBy: null,
        approvedBy: null,
        cashTransactionId: Number(r.id),
        receiptNo: r.voucher_number || `CT-${r.id}`,
        salesInvoiceNo: n?.invoiceNo || r.source_ref || null,
        remarks: r.narration ?? null,
        subtotalAmount: n ? n.netAmount + n.discountAmount : null,
        discountAmount: n?.discountAmount ?? null,
        netAmount: n?.netAmount ?? null,
        taxAmount: n?.taxAmount ?? null,
      });
    });

    // 3) Awaiting cash: Cash-mode invoices not yet posted (Sales DB)
    try {
      const receivedIds = new Set(settledInvoiceIds);
      const pending = await this.cashSalesRepo.findPending(companyKey);
      for (const p of pending) {
        if (receivedIds.has(p.invoice_id)) continue;
        rows.push(
          this.baseItem({
            sourceType: 'CASH_SALES_INVOICE',
            sourceId: p.invoice_id,
            direction: 'RECEIVE',
            voucherNo: p.invoice_no ?? `SI-${p.invoice_id}`,
            date: this.toYmd(p.invoice_date),
            amount: p.amount,
            currency: 'BIF', // replace with company local currency if you need it per row
            party: p.client_name ?? '',
            status: 'NOT_RECEIVED',
            preparedBy: null,
            approvedBy: null,
            salesInvoiceNo: p.invoice_no,
            subtotalAmount: p.subtotal_amount,
            discountAmount: p.discount_amount,
            netAmount: p.net_amount,
            taxAmount: p.tax_amount,
          }),
        );
      }
    } catch (e) {
      this.logger.error(
        `Pending cash invoices fetch failed: ${(e as Error).message}`,
        (e as Error).stack,
      );
    }

    return rows;
  }

  // ─────────────────────────────────────────────────────────────
  // helpers
  // ─────────────────────────────────────────────────────────────

  private mapInSourceType(raw: string | null): CashSourceType {
    const t = String(raw || '').toUpperCase();
    if (t === 'CASH_SALES_INVOICE' || t === 'SALES_INVOICE' || t === 'SI') {
      return 'CASH_SALES_INVOICE';
    }
    if (t === 'PAYROLL') return 'PAYROLL';
    return 'CASH_SALES_INVOICE';
  }

  private baseItem(partial: {
    sourceType: CashSourceType;
    sourceId: number;
    direction: 'PAYMENT' | 'RECEIVE';
    voucherNo: string;
    date: string;
    amount: number;
    currency: string;
    party: string;
    status: CashStatus;
    preparedBy: string | null;
    approvedBy: string | null;
    paymentId?: number | null;
    cashTransactionId?: number | null;
    receiptNo?: string | null;
    remarks?: string | null;
    salesInvoiceNo?: string | null;
    contactPerson?: string | null;
    containerNo?: string | null;
    attachmentUrl?: string | null;
    attachments?: CashVoucherAttachmentDto[];
    subtotalAmount?: number | null;
    discountAmount?: number | null;
    netAmount?: number | null;
    taxAmount?: number | null;
  }): CashVoucherItemDto {
    return {
      key: `${partial.sourceType}-${partial.sourceId}`,
      sourceType: partial.sourceType,
      sourceId: partial.sourceId,
      direction: partial.direction,
      voucherNo: partial.voucherNo,
      date: partial.date,
      voucherType: SOURCE_LABEL[partial.sourceType],
      department: DEPARTMENT_BY_SOURCE[partial.sourceType],
      amount: partial.amount,
      currency: partial.currency,
      party: partial.party,
      status: partial.status,
      preparedBy: partial.preparedBy,
      approvedBy: partial.approvedBy,
      attachmentUrl: partial.attachmentUrl ?? null,
      attachments: partial.attachments ?? [],
      paymentId: partial.paymentId ?? null,
      cashTransactionId: partial.cashTransactionId ?? null,
      receiptNo: partial.receiptNo ?? null,
      remarks: partial.remarks ?? null,
      salesInvoiceNo: partial.salesInvoiceNo ?? null,
      contactPerson: partial.contactPerson ?? null,
      containerNo: partial.containerNo ?? null,
      subtotalAmount: partial.subtotalAmount ?? null,
      discountAmount: partial.discountAmount ?? null,
      netAmount: partial.netAmount ?? null,
      taxAmount: partial.taxAmount ?? null,
    };
  }

  private toYmd(v: Date | string | null | undefined): string {
    return formatDatabaseDateOnly(v) ?? '';
  }

  /** department_master lookup (Users DB). */
  async getDepartmentNames(ids: (number | null | undefined)[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    const uniq = [...new Set(ids.filter((i): i is number => i != null))];
    if (!uniq.length) return out;
    try {
      const rows = await this.usersDs.query(
        `SELECT department_key, department_name
         FROM \`${this.userDb}\`.department_master
         WHERE department_key IN (${uniq.map(() => '?').join(',')})`,
        uniq,
      );
      for (const r of rows) out.set(Number(r.department_key), String(r.department_name ?? ''));
    } catch (e) {
      this.logger.warn(`Department lookup failed: ${(e as Error).message}`);
    }
    return out;
  }

  /** Filter options for the Cash Sales Receive tab. */
  async findCashSalesReceiveFilters(companyKey?: number) {
    const [counts, clientRows] = await Promise.all([
      this.cashSalesRepo.findDepartmentCounts(companyKey),
      this.cashSalesRepo.findClientCounts(companyKey),
    ]);
    const names = await this.getDepartmentNames(counts.map((c) => c.department_id));
    const departments = counts
      .map((c) => ({
        id: c.department_id,
        name: names.get(c.department_id) || `Department #${c.department_id}`,
        count: c.cnt,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const clients = clientRows.map((c) => ({
      id: c.client_id,
      name: c.client_name,
      count: c.cnt,
    }));
    return {
      departments,
      clients,
      statuses: [
        { value: 'RECEIVED', label: 'Received' },
        { value: 'NOT_RECEIVED', label: 'Not Received' },
      ],
    };
  }

  /** One page of Cash Sales Receive rows (paged in SQL on sales_head). */
  async findCashSalesReceivePage(q: CashInvoiceListQuery): Promise<{
    items: CashVoucherItemDto[];
    total: number;
    summary: CashVoucherListSummary;
  }> {
    const { rows, total, summary } = await this.cashSalesRepo.findPage(q);

    // Cash book rows for the received invoices on this page only (Accounts DB)
    const receivedIds = rows.filter((r) => r.received).map((r) => r.invoice_id);
    const cashMap = new Map<number, any>();
    if (receivedIds.length) {
      try {
        const ct = await this.accountsDs.query(
          `
          SELECT id, source_id, payment_date,
                 COALESCE(local_amount, amount) AS amount,
                 COALESCE(currency_code, 'BIF') AS currency_code,
                 narration, receiver_name, paid_by, voucher_number
          FROM cash_transactions
          WHERE direction = 'IN'
            AND source_type = 'CASH_SALES_INVOICE'
            AND status <> 'CANCELLED'
            AND source_id IN (${receivedIds.map(() => '?').join(',')})
          ORDER BY id DESC
          `,
          receivedIds,
        );
        for (const c of ct) {
          const k = Number(c.source_id);
          if (!cashMap.has(k)) cashMap.set(k, c); // newest wins
        }
      } catch (e) {
        this.logger.warn(`Cash receive book lookup failed: ${(e as Error).message}`);
      }
    }

    const deptNames = await this.getDepartmentNames(rows.map((r) => r.department_id));

    const items = rows.map((r) => {
      const c = r.received ? cashMap.get(r.invoice_id) : undefined;
      const item = this.baseItem({
        sourceType: 'CASH_SALES_INVOICE',
        sourceId: r.invoice_id,
        direction: 'RECEIVE',
        voucherNo: c
          ? String(c.voucher_number || r.invoice_no || `CR-${c.id}`)
          : (r.invoice_no ?? `SI-${r.invoice_id}`),
        date: this.toYmd(c ? c.payment_date : r.invoice_date),
        amount: c ? Number(c.amount ?? r.amount) : r.amount,
        currency: String(c?.currency_code || 'BIF').toUpperCase(),
        party: r.client_name ?? '',
        status: r.received ? 'RECEIVED' : 'NOT_RECEIVED',
        preparedBy: null,
        approvedBy: null,
        cashTransactionId: c ? Number(c.id) : null,
        receiptNo: c ? c.voucher_number || `CT-${c.id}` : null,
        salesInvoiceNo: r.invoice_no,
        remarks: c?.narration ?? null,
        subtotalAmount: r.subtotal_amount,
        discountAmount: r.discount_amount,
        netAmount: r.net_amount,
        taxAmount: r.tax_amount,
      });
      item.department =
        (r.department_id != null && deptNames.get(r.department_id)) || item.department;
      item.departmentId = r.department_id;
      return item;
    });

    return { items, total, summary };
  }

  /**
   * Complete detail payload for Purchase Expense or DMC (Cash mode) View popup.
   * Respects single-DB-per-query rule and merges in JS.
   */
  async findImportationCashDetail(
    sourceType: 'PURCHASE_EXPENSE' | 'DMC',
    sourceId: number,
    cashTransactionId?: number,
  ) {
    const inv = this.inventoryDb;
    const userDb = this.userDb;

    if (sourceType === 'PURCHASE_EXPENSE') {
      // 1) Inventory DB: Purchase Expense + Supporting Account + Payee Bank + Parameters
      const peRows = await this.inventoryDs.query(
        `
        SELECT
          pe.*,
          sa.name AS supplier_name,
          sa.account_type AS supplier_account_type,
          sa.supporting_account_type AS supplier_sub_type,
          sa.address AS supplier_address,
          sa.zip_code AS supplier_zip_code,
          sa.transport_mode AS supplier_transport_mode,
          bd.account_holder_name AS payee_account_holder,
          bd.account_number AS payee_account_number,
          bd.bank_branch_name AS payee_bank_branch,
          bd.swift_code AS payee_swift_code,
          bd.iban_code AS payee_iban_code,
          bd.bank_currency AS payee_bank_currency,
          bd.bank_key AS payee_bank_key,
          (
            SELECT GROUP_CONCAT(lp.parameter_details ORDER BY lp.landing_price_key SEPARATOR ', ')
            FROM ${inv}.landing_price_param lp
            WHERE FIND_IN_SET(lp.landing_price_key, REPLACE(pe.parameter_keys, ' ', ''))
          ) AS parameter_names
        FROM ${inv}.purchase_expense pe
        LEFT JOIN ${inv}.supporting_accounts sa
          ON sa.supporting_accounts_key = pe.supporting_accounts_key
        LEFT JOIN ${inv}.bank_details bd
          ON bd.bank_details_key = (
            SELECT bd2.bank_details_key
            FROM ${inv}.bank_details bd2
            WHERE bd2.module_key = sa.supporting_accounts_key
              AND bd2.module_name = 'SUPPORTING-ACCOUNTS'
              AND CAST(IFNULL(bd2.active_status, 1) AS UNSIGNED) = 1
            ORDER BY CAST(IFNULL(bd2.is_primary, 0) AS UNSIGNED) DESC, bd2.bank_details_key DESC
            LIMIT 1
          )
        WHERE pe.expense_id = ?
        LIMIT 1
        `,
        [sourceId],
      );

      const pe = peRows?.[0];
      if (!pe) return null;

      // 1b) Inventory DB: Commercial Invoices (supports comma-separated keys like "23,24,25,26" OR invoice numbers)
      const invRef = String(pe.invoice_number ?? '').trim();
      const commercialInvoices = invRef
        ? await this.inventoryDs
            .query(
              `
              SELECT
                ci.commercial_invoice_key,
                COALESCE(ci.commercial_invoice_number, ci.invoice_number) AS commercial_invoice_no,
                ci.invoice_number,
                ci.invoice_date,
                ci.gross_amount,
                ci.total_amount,
                ci.shipment_status,
                ci.cartons,
                ci.pallets,
                ci.weight,
                ci.volume,
                sm.supplier_name AS ci_supplier_name,
                sm.address AS ci_supplier_address
              FROM ${inv}.commercial_invoice ci
              LEFT JOIN ${inv}.supplier_master sm
                ON sm.supplier_key = ci.supplier_key
              WHERE FIND_IN_SET(ci.commercial_invoice_key, REPLACE(?, ' ', ''))
                 OR TRIM(ci.invoice_number) = ?
                 OR TRIM(ci.commercial_invoice_number) = ?
              ORDER BY ci.commercial_invoice_key ASC
              `,
              [invRef, invRef, invRef],
            )
            .catch(() => [])
        : [];

      const ciKeys = (commercialInvoices as any[])
        .map((c) => Number(c.commercial_invoice_key))
        .filter((k) => Number.isFinite(k) && k > 0);

     // 1c) Inventory DB: Shipment & Container details
      const rawContainerKey = String(pe.container_no ?? '').trim();
      const conds: string[] = [];
      const sParams: any[] = [];

      if (rawContainerKey) {
        if (/^\d+$/.test(rawContainerKey)) {
          conds.push(`sd.shipment_details_key = ?`);
          sParams.push(Number(rawContainerKey));
        }
        conds.push(`TRIM(sd.container_number) = ?`);
        sParams.push(rawContainerKey);
      }
      for (const k of ciKeys) {
        conds.push(`FIND_IN_SET(?, REPLACE(sd.ci_keys, ' ', ''))`);
        sParams.push(k);
      }

      const shipments = conds.length
        ? await this.inventoryDs
            .query(
              `
              SELECT
                sd.shipment_details_key,
                sd.shipment_number,
                sd.container_number,
                sd.bl_number,
                sd.shipment_date,
                sd.etd,
                sd.eta_destination,
                sd.vessel_sailed_date,
                sd.vehicle_name,
                sd.total_weight,
                sd.total_volume,
                sd.supplier_invoice_number,
                sd.ci_keys
              FROM ${inv}.shipment_details sd
              WHERE IFNULL(sd.is_delete, 0) = 0
                AND (${conds.join(' OR ')})
              ORDER BY sd.shipment_details_key DESC
              `,
              sParams,
            )
            .catch(() => [])
        : [];

      const resolvedContainers = [
        ...new Set(
          (shipments as any[])
            .map((s) => String(s.container_number ?? '').trim())
            .filter(Boolean),
        ),
      ];

      const containerDisplay =
        resolvedContainers.join(', ') ||
        (!/^\d+$/.test(rawContainerKey) ? rawContainerKey : '') ||
        null;

      // 1d) Inventory DB: Exonerations matching any resolved container
      const exonerations = resolvedContainers.length
        ? await this.inventoryDs
            .query(
              `
              SELECT
                exonaration_id, container_number, date, check_no,
                amount, penalty_amount, penalty_check_no, penalty_date,
                exoneration_expiry_date, is_active
              FROM ${inv}.exonaration
              WHERE TRIM(container_number) IN (${resolvedContainers.map(() => '?').join(',')})
                AND (is_active = 1 OR is_active IS NULL)
              ORDER BY date DESC, exonaration_id DESC
              `,
              resolvedContainers,
            )
            .catch(() => [])
        : [];

      // 2) Users DB: Currency, Bank names, Creator name, Attachments
      const [currencyRows, bankRows, userNames, attachmentsMap] = await Promise.all([
        pe.currency_key
          ? this.usersDs.query(
              `SELECT currency_code, currency_name FROM \`${userDb}\`.currency_master WHERE currency_key = ? LIMIT 1`,
              [pe.currency_key],
            ).catch(() => [])
          : Promise.resolve([]),
        [pe.bank_key, pe.payee_bank_key].filter(Boolean).length
          ? this.usersDs.query(
              `SELECT bank_key, bank_name FROM \`${userDb}\`.bank_master WHERE bank_key IN (?)`,
              [[pe.bank_key, pe.payee_bank_key].filter(Boolean)],
            ).catch(() => [])
          : Promise.resolve([]),
        fetchUserNames(this.usersDs, [pe.user_id]),
        this.findPurchaseExpenseAttachments([sourceId]),
      ]);

      const bankMap = new Map<number, string>(
        (bankRows as any[]).map((b) => [Number(b.bank_key), String(b.bank_name ?? '')]),
      );

      // 3) Accounts DB: Accounting, Payment & Cash Transaction
      const [accRows, payRows, cashRows] = await Promise.all([
        this.accountsDs.query(
          `SELECT * FROM purchase_expense_accounting WHERE expense_id = ? LIMIT 1`,
          [sourceId],
        ).catch(() => []),
        this.accountsDs.query(
          `SELECT * FROM purchase_expense_payments WHERE expense_id = ? ORDER BY id DESC LIMIT 1`,
          [sourceId],
        ).catch(() => []),
        cashTransactionId
          ? this.accountsDs.query(
              `SELECT * FROM cash_transactions WHERE id = ? AND status <> 'CANCELLED' LIMIT 1`,
              [cashTransactionId],
            ).catch(() => [])
          : this.accountsDs.query(
              `SELECT * FROM cash_transactions
               WHERE source_type = 'PURCHASE_EXPENSE' AND source_id = ? AND status <> 'CANCELLED'
               ORDER BY id DESC LIMIT 1`,
              [sourceId],
            ).catch(() => []),
      ]);

      const cash = cashRows?.[0] ?? null;
      const cashierNames = cash?.paid_by
        ? await fetchUserNames(this.usersDs, [cash.paid_by])
        : new Map<number, string>();

      const acc = accRows?.[0] ?? null;
      const pay = payRows?.[0] ?? null;
      const currencyCode = String(currencyRows?.[0]?.currency_code || 'BIF').toUpperCase();

      return {
        sourceType: 'PURCHASE_EXPENSE' as const,
        sourceId,
        header: {
          referenceNo: pe.invoice_number || pe.invoice_or_voucher_number || `PE-${sourceId}`,
          invoiceNumber: pe.invoice_number ?? null,
          voucherNumber: acc?.expense_voucher_number || pe.invoice_or_voucher_number || null,
          date: this.toYmd(pe.date),
          accountType: pe.account_type ?? null,
          parameterNames: pe.parameter_names ?? null,
          transportMode: pe.transport_mode ?? null,
          paymentMethod: pe.payment_method ?? 'CASH',
          chequeNumber: pe.cheque_number ?? null,
          chequeAmount: pe.cheque_amount != null ? Number(pe.cheque_amount) : null,
          isReimbursementClaim: !!pe.is_reimbursement_claim,
          amount: Number(pe.amount ?? 0),
          currencyCode,
          localAmount: pay?.local_amount != null ? Number(pay.local_amount) : null,
          localCurrency: pay?.local_currency ?? 'BIF',
          exchangeRate: pay?.exchange_rate != null ? Number(pay.exchange_rate) : null,
          remarks: pe.remarks ?? null,
          createdBy: pe.user_id ? userNames.get(Number(pe.user_id)) ?? `User #${pe.user_id}` : null,
          status: pay || cash ? 'PAID' : 'UNPAID',
        },
        shipmentAndInvoices: {
          containerNo: resolvedContainers.join(', ') || null,
          transportMode: pe.transport_mode ?? null,
          shipments: (shipments as any[]).map((s) => ({
            shipmentDetailsKey: Number(s.shipment_details_key),
            shipmentNumber: s.shipment_number ?? null,
            containerNumber: s.container_number ?? null,
            blNumber: s.bl_number ?? null,
            shipmentDate: this.toYmd(s.shipment_date),
            etd: this.toYmd(s.etd),
            etaDestination: this.toYmd(s.eta_destination),
            vesselSailedDate: this.toYmd(s.vessel_sailed_date),
            vehicleName: s.vehicle_name ?? null,
            totalWeight: s.total_weight ?? null,
            totalVolume: s.total_volume ?? null,
          })),
          exonerations: (exonerations as any[]).map((ex) => ({
            exonerationId: Number(ex.exonaration_id),
            containerNumber: ex.container_number ?? null,
            date: this.toYmd(ex.date),
            checkNo: ex.check_no ?? null,
            amount: ex.amount != null ? Number(ex.amount) : 0,
            penaltyAmount: ex.penalty_amount != null ? Number(ex.penalty_amount) : 0,
            penaltyCheckNo: ex.penalty_check_no ?? null,
            expiryDate: this.toYmd(ex.exoneration_expiry_date),
          })),
        },
        partyDetails: {
          supportingAccountsKey: pe.supporting_accounts_key ?? null,
          name: pe.supplier_name ?? null,
          accountType: pe.supplier_account_type ?? null,
          subType: pe.supplier_sub_type ?? null,
          address: pe.supplier_address ?? null,
          zipCode: pe.supplier_zip_code ?? null,
          bankName: pe.payee_bank_key
            ? bankMap.get(Number(pe.payee_bank_key)) ?? null
            : pe.bank_key
              ? bankMap.get(Number(pe.bank_key)) ?? null
              : null,
          accountHolder: pe.payee_account_holder ?? null,
          accountNumber: pe.payee_account_number ?? null,
          branchName: pe.payee_bank_branch ?? null,
          swiftCode: pe.payee_swift_code ?? null,
          ibanCode: pe.payee_iban_code ?? null,
        },
        lineItems: [],
        accounting: {
          expenseBooked: !!acc?.expense_journal_entry_id,
          expenseVoucherNumber: acc?.expense_voucher_number ?? null,
          expenseBookedAt: acc?.expense_booked_at ?? null,
          paymentId: pay?.id != null ? Number(pay.id) : null,
          paymentVoucherNumber: pay?.voucher_number ?? null,
          paymentStatus: pay?.payment_status ?? null,
          isPosted: Number(pay?.is_posted ?? 0) === 1,
        },
        cashTransaction: cash
          ? {
              id: Number(cash.id),
              receiptNo: cash.voucher_number || `CT-${cash.id}`,
              paymentDate: cash.payment_date,
              amount: Number(cash.local_amount ?? cash.amount ?? 0),
              currency: cash.local_currency || cash.currency_code || 'BIF',
              receiverName: cash.receiver_name ?? null,
              paidByName: cash.paid_by
                ? cashierNames.get(Number(cash.paid_by)) ?? `User #${cash.paid_by}`
                : null,
              narration: cash.narration ?? null,
              status: cash.status,
            }
          : null,
        attachments: attachmentsMap.get(sourceId) ?? [],
      };
    }

    // ── DMC ──────────────────────────────────────────────────────
    const dmcRows = await this.inventoryDs.query(
      `SELECT * FROM ${inv}.dmc WHERE dmcid = ? LIMIT 1`,
      [sourceId],
    );
    const dmc = dmcRows?.[0];
    if (!dmc) return null;

    const [dmcDetails, ciRows] = await Promise.all([
      this.inventoryDs.query(
        `SELECT * FROM ${inv}.dmcdetails WHERE dmc_id = ? ORDER BY dmctax_detail_id ASC`,
        [sourceId],
      ).catch(() => []),
      dmc.invoice_key
        ? this.inventoryDs.query(
            `
            SELECT
              ci.commercial_invoice_key,
              COALESCE(ci.commercial_invoice_number, ci.invoice_number) AS commercial_invoice_no,
              ci.invoice_number,
              ci.invoice_date,
              ci.gross_amount,
              ci.total_amount,
              ci.shipment_status,
              ci.cartons,
              ci.pallets,
              ci.weight,
              ci.volume,
              sm.supplier_name,
              sm.address AS supplier_address
            FROM ${inv}.commercial_invoice ci
            LEFT JOIN ${inv}.supplier_master sm
              ON sm.supplier_key = ci.supplier_key
            WHERE ci.commercial_invoice_key = ?
            LIMIT 1
            `,
            [dmc.invoice_key],
          ).catch(() => [])
        : Promise.resolve([]),
    ]);

    const ci = ciRows?.[0] ?? null;

    // Try resolving container number(s) from purchase_expense matching this invoice or DMC voucher
    const containerRows = await this.inventoryDs.query(
      `
      SELECT DISTINCT TRIM(container_no) AS container_no
      FROM ${inv}.purchase_expense
      WHERE TRIM(IFNULL(container_no, '')) <> ''
        AND (
          (? <> '' AND TRIM(invoice_number) = ?)
          OR (? <> '' AND TRIM(invoice_or_voucher_number) = ?)
        )
      `,
      [
        String(ci?.invoice_number ?? '').trim(),
        String(ci?.invoice_number ?? '').trim(),
        String(dmc.dmc_number ?? '').trim(),
        String(dmc.dmc_number ?? '').trim(),
      ],
    ).catch(() => []);

    const [bankRows, userNames] = await Promise.all([
      [dmc.bank_key, dmc.bank_return].filter(Boolean).length
        ? this.usersDs.query(
            `SELECT bank_key, bank_name FROM \`${userDb}\`.bank_master WHERE bank_key IN (?)`,
            [[dmc.bank_key, dmc.bank_return].filter(Boolean)],
          ).catch(() => [])
        : Promise.resolve([]),
      fetchUserNames(this.usersDs, [dmc.user_id]),
    ]);
    const bankMap = new Map<number, string>(
      (bankRows as any[]).map((b) => [Number(b.bank_key), String(b.bank_name ?? '')]),
    );

    const [accRows, cashRows] = await Promise.all([
      this.accountsDs.query(
        `SELECT * FROM dmc_accounting WHERE dmc_id = ? LIMIT 1`,
        [sourceId],
      ).catch(() => []),
      cashTransactionId
        ? this.accountsDs.query(
            `SELECT * FROM cash_transactions WHERE id = ? AND status <> 'CANCELLED' LIMIT 1`,
            [cashTransactionId],
          ).catch(() => [])
        : this.accountsDs.query(
            `SELECT * FROM cash_transactions
             WHERE source_type = 'DMC' AND source_id = ? AND status <> 'CANCELLED'
             ORDER BY id DESC LIMIT 1`,
            [sourceId],
          ).catch(() => []),
    ]);

    const acc = accRows?.[0] ?? null;
    const cash = cashRows?.[0] ?? null;
    const cashierNames = cash?.paid_by
      ? await fetchUserNames(this.usersDs, [cash.paid_by])
      : new Map<number, string>();

    const reimbursableAmount =
      Number(dmc.total_reimbursable) === 1
        ? Number(dmc.total_amount ?? 0)
        : (dmcDetails as any[]).reduce(
            (s, d) => s + (Number(d.reimbursable) === 1 ? Number(d.amount ?? 0) : 0),
            0,
          );

    return {
      sourceType: 'DMC' as const,
      sourceId,
      header: {
        referenceNo: dmc.dmc_number || dmc.voucher_number || `DMC-${sourceId}`,
        dmcNumber: dmc.dmc_number ?? null,
        voucherNumber: dmc.voucher_number ?? null,
        date: this.toYmd(dmc.dmc_date || dmc.entry_date),
        entryDate: this.toYmd(dmc.entry_date),
        paymentPurpose: dmc.payment_purpose ?? null,
        paymentMethod: dmc.mode_of_payment ?? 'CASH',
        chequeNumber: dmc.cheque_number ?? null,
        chequeDate: this.toYmd(dmc.cheque_date),
        amount: Number(dmc.total_amount ?? 0),
        supplementDmcAmount:
          dmc.supplement_dmc_amount != null ? Number(dmc.supplement_dmc_amount) : null,
        reimbursableAmount,
        globalReimbursable: Number(dmc.total_reimbursable) === 1,
        amountReturnDate: this.toYmd(dmc.amount_return_date),
        bankReturnName: dmc.bank_return ? bankMap.get(Number(dmc.bank_return)) ?? null : null,
        currencyCode: 'BIF',
        localAmount: Number(dmc.total_amount ?? 0),
        localCurrency: 'BIF',
        createdBy: dmc.user_id ? userNames.get(Number(dmc.user_id)) ?? `User #${dmc.user_id}` : null,
        status: cash || acc?.allocation_journal_entry_id ? 'PAID' : 'UNPAID',
      },
      shipmentAndInvoices: {
        containerNo:
          (containerRows as any[]).map((c) => c.container_no).filter(Boolean).join(', ') || null,
        commercialInvoices: ci
          ? [
              {
                commercialInvoiceKey: Number(ci.commercial_invoice_key),
                commercialInvoiceNo: ci.commercial_invoice_no ?? ci.invoice_number,
                invoiceDate: this.toYmd(ci.invoice_date),
                supplierName: ci.supplier_name ?? null,
                grossAmount: ci.gross_amount != null ? Number(ci.gross_amount) : null,
                totalAmount: ci.total_amount != null ? Number(ci.total_amount) : null,
                shipmentStatus: ci.shipment_status ?? null,
                cartons: ci.cartons ?? null,
                pallets: ci.pallets ?? null,
                weight: ci.weight ?? null,
                volume: ci.volume ?? null,
              },
            ]
          : [],
        exonerations: [],
      },
      partyDetails: {
        name: ci?.supplier_name ?? dmc.payment_purpose ?? null,
        address: ci?.supplier_address ?? null,
        bankName: dmc.bank_key ? bankMap.get(Number(dmc.bank_key)) ?? null : null,
      },
      lineItems: (dmcDetails as any[]).map((d) => ({
        id: Number(d.dmctax_detail_id),
        dmcTaxId: d.dmc_tax_id != null ? Number(d.dmc_tax_id) : null,
        amount: Number(d.amount ?? 0),
        reimbursable: Number(d.reimbursable) === 1,
      })),
      accounting: {
        expenseBooked: !!acc?.expense_journal_entry_id,
        expenseVoucherNumber: acc?.expense_voucher_number ?? null,
        expenseBookedAt: acc?.expense_booked_at ?? null,
        allocationBooked: !!acc?.allocation_journal_entry_id,
        allocationVoucherNumber: acc?.allocation_voucher_number ?? null,
        reimbursementBooked: !!acc?.reimbursement_journal_entry_id,
        reimbursementVoucherNumber: acc?.reimbursement_voucher_number ?? null,
        reimbursementAmount:
          acc?.reimbursement_amount != null ? Number(acc.reimbursement_amount) : null,
      },
      cashTransaction: cash
        ? {
            id: Number(cash.id),
            receiptNo: cash.voucher_number || `CT-${cash.id}`,
            paymentDate: cash.payment_date,
            amount: Number(cash.local_amount ?? cash.amount ?? 0),
            currency: cash.local_currency || cash.currency_code || 'BIF',
            receiverName: cash.receiver_name ?? null,
            paidByName: cash.paid_by
              ? cashierNames.get(Number(cash.paid_by)) ?? `User #${cash.paid_by}`
              : null,
            narration: cash.narration ?? null,
            status: cash.status,
          }
        : null,
      attachments: [],
    };
  }
}