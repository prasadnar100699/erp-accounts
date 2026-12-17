import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryRunner } from 'typeorm';

export interface CashHistoryQuery {
  search?: string;
  fromDate?: string;
  toDate?: string;
  sourceType?: string;
  direction?: 'IN' | 'OUT';
  paidBy?: number;
  page?: number;
  limit?: number;
}

export interface CashTransactionRow {
  id: number;
  source_type: string;
  direction: 'IN' | 'OUT';
  source_id: number;
  source_ref: string | null;
  payment_date: Date | string;
  amount: number;
  currency_code: string | null;
  local_currency: string | null;
  local_amount: number | null;
  narration: string | null;
  receiver_name: string | null;
  paid_by: number | null;
  status: string;
  voucher_number: string | null;
  created_at: string;
  payment_mode_id?: number | null;
  payment_mode_name?: string | null;
  payment_mode_category?: string | null;
  ledger_account_id?: number | null;
  reference_no?: string | null;
  instrument_date?: Date | string | null;
}

@Injectable()
export class CashTransactionRepository {
  private readonly logger = new Logger(CashTransactionRepository.name);
  private readonly inventoryDb =
    process.env.INVENTORY_DB_NAME?.trim() || 'alchem_inventory';

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,
  ) {}

  async findHistory(
    query: CashHistoryQuery,
  ): Promise<{ rows: CashTransactionRow[]; total: number }> {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 50, 200);
    const offset = (page - 1) * limit;

    const where: string[] = [`status <> 'CANCELLED'`];
    const params: any[] = [];

    if (query.sourceType) {
      where.push(`source_type = ?`);
      params.push(query.sourceType);
    }
    if (query.direction) {
      where.push(`direction = ?`);
      params.push(query.direction);
    }
    if (query.paidBy != null) {
      where.push(`paid_by = ?`);
      params.push(query.paidBy);
    }
    if (query.fromDate) {
      where.push(`DATE(payment_date) >= ?`);
      params.push(query.fromDate);
    }
    if (query.toDate) {
      where.push(`DATE(payment_date) <= ?`);
      params.push(query.toDate);
    }
    if (query.search?.trim()) {
      where.push(`(
        source_ref LIKE ? OR voucher_number LIKE ?
        OR narration LIKE ? OR CAST(source_id AS CHAR) LIKE ?
      )`);
      const q = `%${query.search.trim()}%`;
      params.push(q, q, q, q);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const countRows = await this.dataSource.query(
      `SELECT COUNT(*) AS cnt FROM cash_transactions ${whereSql}`,
      params,
    );
    const total = Number(countRows?.[0]?.cnt ?? 0);

    const rows = await this.dataSource.query(
      `
      SELECT
        ct.id, ct.source_type, ct.direction, ct.source_id, ct.source_ref,
        ct.payment_date, ct.amount, ct.currency_code, ct.local_currency,
        ct.local_amount, ct.narration, ct.receiver_name,
        ct.paid_by, ct.status, ct.voucher_number, ct.created_at,
        ct.payment_mode_id, pm.name AS payment_mode_name,
        pm.category AS payment_mode_category,
        ct.ledger_account_id, ct.reference_no, ct.instrument_date
      FROM cash_transactions ct
      LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id
      ${whereSql}
      ORDER BY ct.payment_date DESC, ct.id DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset],
    );

    return { rows, total };
  }

  /**
   * Party names are no longer stored on the cash row. Look them up from the
   * source records, one query per database. Key: `${source_type}-${source_id}`.
   */
  async resolveParties(
    rows: Pick<CashTransactionRow, 'source_type' | 'source_id'>[],
  ): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const idsOf = (type: string) => [
      ...new Set(
        rows.filter((r) => r.source_type === type).map((r) => Number(r.source_id)),
      ),
    ];
    const ph = (ids: number[]) => ids.map(() => '?').join(',');

    const si = idsOf('SI_EXPENSE');
    const pe = idsOf('PURCHASE_EXPENSE');
    const dmc = idsOf('DMC');

    if (si.length) {
      try {
        const r = await this.dataSource.query(
          `SELECT expense_id, client_name FROM sti_expense_details
           WHERE expense_id IN (${ph(si)})`,
          si,
        );
        for (const x of r) out.set(`SI_EXPENSE-${x.expense_id}`, x.client_name ?? '');
      } catch (e) {
        this.logger.error(`SI party lookup failed: ${(e as Error).message}`);
      }
    }

    if (pe.length) {
      try {
        const r = await this.inventoryDs.query(
          `SELECT pe.expense_id, sa.name AS party
           FROM ${this.inventoryDb}.purchase_expense pe
           LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
             ON sa.supporting_accounts_key = pe.supporting_accounts_key
           WHERE pe.expense_id IN (${ph(pe)})`,
          pe,
        );
        for (const x of r) out.set(`PURCHASE_EXPENSE-${x.expense_id}`, x.party ?? '');
      } catch (e) {
        this.logger.error(`PE party lookup failed: ${(e as Error).message}`);
      }
    }

    if (dmc.length) {
      try {
        const r = await this.inventoryDs.query(
          `SELECT dmcid, payment_purpose FROM ${this.inventoryDb}.dmc
           WHERE dmcid IN (${ph(dmc)})`,
          dmc,
        );
        for (const x of r) out.set(`DMC-${x.dmcid}`, x.payment_purpose ?? '');
      } catch (e) {
        this.logger.error(`DMC party lookup failed: ${(e as Error).message}`);
      }
    }

    const empAdv = idsOf('EMPLOYEE_ADVANCE');
    const empClm = idsOf('EMPLOYEE_CLAIM');
    const hrms = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';
    const userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';

    for (const [type, ids, table] of [
      ['EMPLOYEE_ADVANCE', empAdv, 'expense_advance_request'],
      ['EMPLOYEE_CLAIM', empClm, 'expense_claim'],
    ] as const) {
      if (!ids.length) continue;
      try {
        const r = await this.inventoryDs.query(
          `SELECT t.id, CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name
           FROM \`${hrms}\`.${table} t
           LEFT JOIN \`${userDb}\`.users u ON u.user_key = t.employee_id
           WHERE t.id IN (${ph(ids)})`,
          ids,
        );
        for (const x of r) out.set(`${type}-${x.id}`, x.employee_name ?? '');
      } catch (e) {
        this.logger.error(`${type} party lookup failed: ${(e as Error).message}`);
      }
    }

    return out;
  }

  /** 'YYYY-MM-DD' -> 'YYYY-MM-DD HH:mm:ss' using current server time. */
  private withTime(v: string): string {
    if (/\d{2}:\d{2}/.test(v)) return v.replace('T', ' ').slice(0, 19);
    const n = new Date();
    const p = (x: number) => String(x).padStart(2, '0');
    return `${v.slice(0, 10)} ${p(n.getHours())}:${p(n.getMinutes())}:${p(n.getSeconds())}`;
  }

  async insert(
    payload: {
      source_type: string;
      direction?: 'IN' | 'OUT';
      source_id: number;
      source_ref?: string | null;
      company_key?: number | null;
      payment_date: string;
      amount: number;
      currency_code?: string | null;
      local_currency?: string | null;
      exchange_rate?: number | null;
      local_amount?: number | null;
      narration?: string | null;
      receiver_name?: string | null;
      paid_by: number; // user_key
      status?: string;
      ledger_account_id?: number | null;
      payment_mode_id?: number | null;
      reference_no?: string | null;
      instrument_date?: string | null;
      clearance_status?: 'NOT_REQUIRED' | 'PENDING' | 'CLEARED' | 'REJECTED';
      purchase_expense_payment_id?: number | null;
      sti_expense_details_id?: number | null;
    },
    runner?: QueryRunner | EntityManager,
  ): Promise<number> {
    const manager = runner
      ? 'manager' in runner
        ? runner.manager
        : runner
      : this.dataSource.manager;
    const result = await manager.query(
      `
      INSERT INTO cash_transactions
      (source_type, direction, source_id, source_ref, company_key, payment_date, amount,
       currency_code, local_currency, exchange_rate, local_amount,
       narration, receiver_name, paid_by, status,
       ledger_account_id, payment_mode_id, reference_no, instrument_date, clearance_status,
       purchase_expense_payment_id, sti_expense_details_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `,
      [
        payload.source_type,
        payload.direction ?? 'OUT',
        payload.source_id,
        payload.source_ref ?? null,
        payload.company_key ?? null,
        this.withTime(payload.payment_date),
        payload.amount,
        payload.currency_code ?? 'BIF',
        payload.local_currency ?? 'BIF',
        payload.exchange_rate ?? null,
        payload.local_amount ?? payload.amount,
        payload.narration ?? null,
        payload.receiver_name ?? null,
        payload.paid_by,
        payload.status ?? 'CASH_PAID',
        payload.ledger_account_id ?? null,
        payload.payment_mode_id ?? null,
        payload.reference_no ?? null,
        payload.instrument_date ?? null,
        payload.clearance_status ?? 'NOT_REQUIRED',
        payload.purchase_expense_payment_id ?? null,
        payload.sti_expense_details_id ?? null,
      ],
    );
    return Number(result.insertId);
  }

  async exists(sourceType: string, sourceId: number): Promise<boolean> {
    const rows = await this.dataSource.query(
      `SELECT id FROM cash_transactions WHERE source_type = ? AND source_id = ? LIMIT 1`,
      [sourceType, sourceId],
    );
    return !!rows?.[0];
  }

  async markPosted(
    purchaseExpensePaymentId: number,
    journalEntryId: number,
    voucherNumber: string,
    queryRunner?: QueryRunner,
  ) {
    const manager = queryRunner?.manager ?? this.dataSource;
    await manager.query(
      `
      UPDATE cash_transactions
      SET status = 'POSTED', journal_entry_id = ?, voucher_number = ?
      WHERE purchase_expense_payment_id = ?
      `,
      [journalEntryId, voucherNumber, purchaseExpensePaymentId],
    );
  }

  async findById(id: number): Promise<CashTransactionRow | null> {
    const rows = await this.dataSource.query(
      `
      SELECT
        ct.id, ct.source_type, ct.direction, ct.source_id, ct.source_ref, ct.payment_date, ct.amount,
        ct.currency_code, ct.local_currency, ct.local_amount, ct.narration, ct.receiver_name,
        ct.paid_by, ct.status, ct.voucher_number, ct.created_at,
        ct.payment_mode_id, pm.name AS payment_mode_name, ct.reference_no, ct.instrument_date
      FROM cash_transactions ct
      LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id
      WHERE ct.id = ? AND ct.status <> 'CANCELLED'
      LIMIT 1
      `,
      [id],
    );
    return rows?.[0] ?? null;
  }


  // Attach a journal entry to an existing cash transaction. This is used after the accounting engine has posted the transaction.
  async attachJournal(
    id: number,
    journalEntryId: number,
    voucherNumber: string | null,
    runner?: QueryRunner | EntityManager,
  ): Promise<void> {
    const manager = runner
      ? 'manager' in runner ? runner.manager : runner
      : this.dataSource.manager;
    await manager.query(
      `UPDATE cash_transactions
       SET status = 'POSTED', journal_entry_id = ?, voucher_number = ?
       WHERE id = ?`,
      [journalEntryId, voucherNumber, id],
    );
  }
}