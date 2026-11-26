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
    let sql = `
      SELECT
        pe.expense_id AS source_id,
        pe.user_id AS created_by,
        COALESCE(NULLIF(pe.invoice_number, ''), NULLIF(pe.invoice_or_voucher_number, ''),
                 CONCAT('PE-', pe.expense_id)) AS fallback_voucher_no,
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
      const voucherNo = voucherMap.get(id) || String(e.fallback_voucher_no ?? `PE-${id}`);

      const attachments = attachmentMap.get(id) ?? [];

      return this.baseItem({
        sourceType: 'PURCHASE_EXPENSE',
        sourceId: id,
        direction: 'PAYMENT',
        voucherNo,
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
    let sql = `
      SELECT
        dmc.dmcid AS source_id,
        dmc.dmc_number AS voucher_no,
        dmc.dmc_date,
        dmc.total_amount AS amount,
        dmc.payment_purpose,
        dmc.voucher_number AS inventory_voucher,
        dmc.company_key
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

      return this.baseItem({
        sourceType: 'DMC',
        sourceId: id,
        direction: 'PAYMENT',
        voucherNo: String(d.voucher_no || d.inventory_voucher || `DMC-${id}`),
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
          COALESCE(r.approved_amount, r.advance_amount, 0) AS amount,
          UPPER(COALESCE(NULLIF(TRIM(r.currency), ''), 'BIF')) AS currency_code,
          r.company_key,
          r.employee_id,
          CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name,
          l.expense_names,
          r.purpose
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
          c.purpose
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

  /** One cash-only employee expense, for the confirm step. Null if not eligible. */
  async findEmployeeCashSource(kind: 'ADVANCE' | 'CLAIM', id: number) {
    const { sql, params } = this.employeeCashSql(kind, undefined, id);
    const rows = await this.inventoryDs.query(sql, params);
    const r = rows?.[0];
    if (!r) return null;
    return {
      id: Number(r.source_id),
      refNo: String(r.ref_no ?? ''),
      amount: Number(r.amount ?? 0),
      currency: String(r.currency_code || 'BIF').toUpperCase(),
      companyKey: r.company_key != null ? Number(r.company_key) : null,
    };
  }

  /** Cash employee advances + claims, merged with the cash book (PAID when a cash row exists). */
  async findEmployeeExpensePaymentRows(companyKey?: number): Promise<CashVoucherItemDto[]> {
    const out: CashVoucherItemDto[] = [];

    for (const kind of ['ADVANCE', 'CLAIM'] as const) {
      const sourceType: CashSourceType = kind === 'ADVANCE' ? 'EMPLOYEE_ADVANCE' : 'EMPLOYEE_CLAIM';

      // 1) HRMS only
      let docs: any[] = [];
      try {
        const { sql, params } = this.employeeCashSql(kind, companyKey);
        docs = await this.inventoryDs.query(sql, params);
      } catch (e) {
        this.logger.error(`Employee ${kind} cash fetch failed: ${(e as Error).message}`, (e as Error).stack);
        continue;
      }
      if (!docs.length) continue;

      // 2) Accounts DB only
      const ids = docs.map((d) => Number(d.source_id));
      let cashRows: any[] = [];
      try {
        cashRows = await this.accountsDs.query(
          `
          SELECT id, source_id, payment_date, paid_by, narration, receiver_name
          FROM cash_transactions
          WHERE source_type = ?
            AND source_id IN (${ids.map(() => '?').join(',')})
            AND IFNULL(status, '') <> 'CANCELLED'
          ORDER BY id DESC
          `,
          [sourceType, ...ids],
        );
      } catch (e) {
        this.logger.error(`Employee ${kind} cash book fetch failed: ${(e as Error).message}`);
      }
      const cashMap = new Map<number, any>();
      for (const c of cashRows) {
        const k = Number(c.source_id);
        if (!cashMap.has(k)) cashMap.set(k, c); // newest wins
      }

      // 3) Users DB only: cashier names
      const payerKeys = [...new Set(cashRows.map((c) => Number(c.paid_by)).filter((n) => Number.isSafeInteger(n) && n > 0))];
      const names = await fetchUserNames(this.usersDs, payerKeys);

      // 4) Merge
      for (const d of docs) {
        const id = Number(d.source_id);
        const cash = cashMap.get(id);
        const paid = !!cash;
        const party = [d.employee_name, d.expense_names]
          .map((v) => String(v ?? '').trim())
          .filter(Boolean)
          .join(' | ');
        const paidBy = Number(cash?.paid_by);

        out.push(
          this.baseItem({
            sourceType,
            sourceId: id,
            direction: 'PAYMENT',
            voucherNo: String(d.ref_no || (kind === 'ADVANCE' ? `ADV-${id}` : `CLM-${id}`)),
            date: this.toYmd(paid ? cash.payment_date : d.doc_date),
            amount: Number(d.amount ?? 0),
            currency: String(d.currency_code || 'BIF').toUpperCase(),
            party,
            status: paid ? 'PAID' : 'UNPAID',
            preparedBy: paid && Number.isSafeInteger(paidBy) && paidBy > 0
              ? names.get(paidBy) ?? `User #${paidBy}` : null,
            approvedBy: null,
            cashTransactionId: cash?.id != null ? Number(cash.id) : null,
            remarks: cash?.narration || d.purpose || null,
          }),
        );
      }
    }
    return out;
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
      subtotalAmount: partial.subtotalAmount ?? null,
      discountAmount: partial.discountAmount ?? null,
      netAmount: partial.netAmount ?? null,
      taxAmount: partial.taxAmount ?? null,
    };
  }

  /**
   * Returns YYYY-MM-DD using LOCAL date parts. MySQL DATE/DATETIME values
   * arrive as JS Date objects in server-local time; toISOString() would
   * convert to UTC and shift the day back in timezones ahead of UTC (e.g. IST).
   */
  private toYmd(v: Date | string | null | undefined): string {
    if (!v) return '';
    if (v instanceof Date) {
      if (Number.isNaN(v.getTime())) return '';
      const y = v.getFullYear();
      const m = String(v.getMonth() + 1).padStart(2, '0');
      const d = String(v.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const s = String(v);
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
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
}