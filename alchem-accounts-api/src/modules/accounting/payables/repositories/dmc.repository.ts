// src/modules/accounting/payables/repositories/dmc.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class DmcRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
  ) {}

  async findDmcs(companyKey?: number): Promise<any[]> {
    let sql = `
      SELECT
        dmc.dmcid,
        dmc.dmc_number,
        dmc.dmc_date,
        dmc.entry_date,
        dmc.cheque_date,
        dmc.cheque_number,
        dmc.company_key,
        dmc.invoice_key,
        dmc.mode_of_payment,
        dmc.total_amount,
        dmc.user_id,
        dmc.voucher_number,
        dmc.bank_key,
        dmc.payment_purpose,
        dmc.supplement_dmc_amount,
        dmc.total_reimbursable AS global_reimbursable,
        dmc.amount_return_date,
        dmc.bank_return,

        CASE
          WHEN dmc.total_reimbursable = 1
          THEN dmc.total_amount
          ELSE COALESCE(
            SUM(
              CASE
                WHEN dmcd.reimbursable = 1
                THEN dmcd.amount
                ELSE 0
              END
            ), 0
          )
        END AS reimbursable_amount,

        CASE
          WHEN dmc.total_reimbursable = 1
          THEN 'Reimbursable'
          WHEN SUM(
            CASE
              WHEN dmcd.reimbursable = 1
              THEN 1
              ELSE 0
            END
          ) = 0
          THEN 'No Reimbursable'
          WHEN SUM(
            CASE
              WHEN dmcd.reimbursable = 1
              THEN 1
              ELSE 0
            END
          ) = COUNT(dmcd.dmctax_detail_id)
          THEN 'Reimbursable'
          ELSE 'Partially Reimbursable'
        END AS reimbursement_status

      FROM ${this.inventoryDb}.dmc AS dmc
      LEFT JOIN ${this.inventoryDb}.dmcdetails AS dmcd
        ON dmcd.dmc_id = dmc.dmcid
    `;

    const params: any[] = [];
    if (companyKey != null) {
      sql += ` WHERE dmc.company_key = ?`;
      params.push(companyKey);
    }

    sql += `
      GROUP BY dmc.dmcid
      ORDER BY dmc.dmc_date DESC, dmc.dmcid DESC
    `;

    return this.inventoryDataSource.query(sql, params);
  }

  async findById(dmcId: number): Promise<any | null> {
    const sql = `
      SELECT
        dmc.*,
        CASE
          WHEN dmc.total_reimbursable = 1
          THEN dmc.total_amount
          ELSE COALESCE(
            (
              SELECT SUM(CASE WHEN dmcd.reimbursable = 1 THEN dmcd.amount ELSE 0 END)
              FROM ${this.inventoryDb}.dmcdetails dmcd
              WHERE dmcd.dmc_id = dmc.dmcid
            ), 0
          )
        END AS reimbursable_amount
      FROM ${this.inventoryDb}.dmc dmc
      WHERE dmc.dmcid = ?
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [dmcId]);
    return rows[0] ?? null;
  }

  async findDetails(dmcId: number): Promise<any[]> {
    return this.inventoryDataSource.query(
      `
      SELECT *
      FROM ${this.inventoryDb}.dmcdetails
      WHERE dmc_id = ?
      ORDER BY dmctax_detail_id
      `,
      [dmcId],
    );
  }

  async findAccountingByDmcId(dmcId: number) {
    const rows = await this.accountsDataSource.query(
      `
      SELECT
        id,
        dmc_id,
        company_key,

        expense_journal_entry_id,
        expense_voucher_number,
        expense_booked_at,

        allocation_journal_entry_id,
        allocation_voucher_number,
        payment_id,
        allocation_booked_at,

        reimbursement_journal_entry_id,
        reimbursement_voucher_number,
        reimbursement_booked_at,
        reimbursement_amount,

        created_at,
        updated_at

      FROM dmc_accounting
      WHERE dmc_id = ?
      LIMIT 1
      `,
      [dmcId],
    );

    return rows[0] ?? null;
  }

  async findAccountingByDmcIds(dmcIds: number[]) {
    if (!dmcIds.length) return [];

    const placeholders = dmcIds.map(() => '?').join(',');

    return this.accountsDataSource.query(
      `
      SELECT
        id,
        dmc_id,
        company_key,

        -- Expense booking / Expense JV
        expense_journal_entry_id,
        expense_voucher_number,
        expense_booked_at,

        -- Cash / Bank allocation / Payment JV
        allocation_journal_entry_id,
        allocation_voucher_number,
        payment_id,
        allocation_booked_at,

        -- Future reimbursement / return JV
        reimbursement_journal_entry_id,
        reimbursement_voucher_number,
        reimbursement_booked_at,
        reimbursement_amount,

        -- Existing timestamps
        created_at,
        updated_at

      FROM dmc_accounting
      WHERE dmc_id IN (${placeholders})
      `,
      dmcIds,
    );
  }

  async upsertExpenseBooking(
    data: {
      dmc_id: number;
      company_key?: number | null;
      expense_journal_entry_id: number;
      expense_voucher_number: string;
    },
    queryRunner: import('typeorm').QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      INSERT INTO dmc_accounting
        (dmc_id, company_key, expense_journal_entry_id, expense_voucher_number, expense_booked_at)
      VALUES (?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        expense_journal_entry_id = VALUES(expense_journal_entry_id),
        expense_voucher_number = VALUES(expense_voucher_number),
        expense_booked_at = NOW(),
        updated_at = NOW()
      `,
      [
        data.dmc_id,
        data.company_key ?? null,
        data.expense_journal_entry_id,
        data.expense_voucher_number,
      ],
    );
  }

  /**
   * Records the cash/bank allocation (payment) against an already-booked
   * DMC expense. Uses the same upsert-into-dmc_accounting pattern as
   * upsertExpenseBooking, but writes the allocation_* columns instead.
   *
   * NOTE: assumes dmc_accounting has allocation_journal_entry_id,
   * allocation_voucher_number, payment_id and allocation_booked_at
   * columns (mirroring the expense_* columns) — confirm these exist,
   * since mapSingle() in DmcService already reads them.
   */
  async upsertAllocationBooking(
    data: {
      dmc_id: number;
      company_key?: number | null;
      allocation_journal_entry_id: number;
      allocation_voucher_number: string;
      payment_id?: number | null;
    },
    queryRunner: import('typeorm').QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      INSERT INTO dmc_accounting
        (dmc_id, company_key, allocation_journal_entry_id, allocation_voucher_number, payment_id, allocation_booked_at)
      VALUES (?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        allocation_journal_entry_id = VALUES(allocation_journal_entry_id),
        allocation_voucher_number = VALUES(allocation_voucher_number),
        payment_id = VALUES(payment_id),
        allocation_booked_at = NOW(),
        updated_at = NOW()
      `,
      [
        data.dmc_id,
        data.company_key ?? null,
        data.allocation_journal_entry_id,
        data.allocation_voucher_number,
        data.payment_id ?? null,
      ],
    );
  }

  async upsertReimbursementBooking(
    data: {
      dmc_id: number;
      company_key?: number | null;
      reimbursement_journal_entry_id: number;
      reimbursement_voucher_number: string;
      reimbursement_amount: number;
    },
    queryRunner: import('typeorm').QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      INSERT INTO dmc_accounting
        (
          dmc_id,
          company_key,
          reimbursement_journal_entry_id,
          reimbursement_voucher_number,
          reimbursement_amount,
          reimbursement_booked_at
        )
      VALUES (?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        reimbursement_journal_entry_id = VALUES(reimbursement_journal_entry_id),
        reimbursement_voucher_number = VALUES(reimbursement_voucher_number),
        reimbursement_amount = VALUES(reimbursement_amount),
        reimbursement_booked_at = NOW(),
        updated_at = NOW()
      `,
      [
        data.dmc_id,
        data.company_key ?? null,
        data.reimbursement_journal_entry_id,
        data.reimbursement_voucher_number,
        data.reimbursement_amount,
      ],
    );
  }

  async findCashPaidDmcIds(dmcIds: number[]): Promise<Set<number>> {
    if (!dmcIds.length) return new Set();
    const placeholders = dmcIds.map(() => '?').join(',');
    const rows = await this.accountsDataSource.query(
      `
      SELECT source_id
      FROM cash_transactions
      WHERE source_type = 'DMC'
        AND source_id IN (${placeholders})
        AND IFNULL(status, '') <> 'CANCELLED'
      `,
      dmcIds,
    );
    return new Set((rows as any[]).map((r) => Number(r.source_id)));
  }

  async findCashTransactionByDmcId(dmcId: number) {
    const rows = await this.accountsDataSource.query(
      `
      SELECT *
      FROM cash_transactions
      WHERE source_type = 'DMC'
        AND source_id = ?
        AND IFNULL(status, '') <> 'CANCELLED'
      LIMIT 1
      `,
      [dmcId],
    );
    return rows[0] ?? null;
  }

  /** Cash-book rows for these DMCs (newest first). */
  async findCashTransactionsByDmcIds(dmcIds: number[]) {
    if (!dmcIds.length) return [];
    const placeholders = dmcIds.map(() => '?').join(',');
    return this.accountsDataSource.query(
      `
      SELECT id, source_id, payment_date, paid_by_name, local_amount
      FROM cash_transactions
      WHERE source_type = 'DMC'
        AND source_id IN (${placeholders})
        AND IFNULL(status, '') <> 'CANCELLED'
      ORDER BY id DESC
      `,
      dmcIds,
    );
  }
}