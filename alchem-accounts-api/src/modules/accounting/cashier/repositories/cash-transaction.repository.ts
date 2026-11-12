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
  payment_date: string;
  amount: number;
  currency_code: string | null;
  local_amount: number | null;
  payee_name: string | null;
  narration: string | null;
  paid_by: number | null;
  status: string;
  voucher_number: string | null;
  created_at: string;
}

@Injectable()
export class CashTransactionRepository {
  private readonly logger = new Logger(CashTransactionRepository.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async findHistory(query: CashHistoryQuery): Promise<{ rows: CashTransactionRow[]; total: number }> {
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
      where.push(`payment_date >= ?`);
      params.push(query.fromDate);
    }
    if (query.toDate) {
      where.push(`payment_date <= ?`);
      params.push(query.toDate);
    }
    if (query.search?.trim()) {
      where.push(`(
        source_ref LIKE ? OR payee_name LIKE ? OR voucher_number LIKE ?
        OR narration LIKE ? OR CAST(source_id AS CHAR) LIKE ?
      )`);
      const q = `%${query.search.trim()}%`;
      params.push(q, q, q, q, q);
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
        id, source_type, direction, source_id, source_ref, payment_date, amount,
        currency_code, local_amount, payee_name, narration,
        paid_by, status, voucher_number, created_at
      FROM cash_transactions
      ${whereSql}
      ORDER BY payment_date DESC, id DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset],
    );

    return { rows, total };
  }

  async insert(payload: {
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
    payee_name?: string | null;
    payee_key?: number | string | null;
    narration?: string | null;
    paid_by: number;
    status?: string;
    ledger_account_id?: number | null;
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
       payee_name, payee_key, narration, paid_by, status,
       ledger_account_id, purchase_expense_payment_id, sti_expense_details_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `,
      [
        payload.source_type,
        payload.direction ?? 'OUT',
        payload.source_id,
        payload.source_ref ?? null,
        payload.company_key ?? null,
        payload.payment_date,
        payload.amount,
        payload.currency_code ?? 'BIF',
        payload.local_currency ?? 'BIF',
        payload.exchange_rate ?? null,
        payload.local_amount ?? payload.amount,
        payload.payee_name ?? null,
        payload.payee_key ?? null,
        payload.narration ?? null,
        payload.paid_by,
        payload.status ?? 'CASH_PAID',
        payload.ledger_account_id ?? null,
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
}