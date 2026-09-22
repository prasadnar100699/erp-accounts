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
}