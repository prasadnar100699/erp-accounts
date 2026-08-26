import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BankMappingResponseDto } from '../dto/bank-mapping-response.dto';

@Injectable()
export class ARBankRepository {
  constructor(private readonly dataSource: DataSource) {}

  async getMappedBanks(): Promise<BankMappingResponseDto[]> {
    // bank_details lives in INVENTORY DB; bank_master lives in USERS DB
    const inventoryDb =
      process.env.INVENTORY_DB_NAME || process.env.USER_INVENTORY_DB_NAME;
    const userDb = process.env.USER_DB_NAME || process.env.MAIN_USER_DB_NAME;

    const rows = await this.dataSource.query(
      `
      SELECT DISTINCT
          blm.bank_id,

          COALESCE(
              bm.bank_name,
              coa.name,
              CONCAT('Bank #', blm.bank_id)
          ) AS bank_name,

          cbd.swift_code,

          blm.ledger_account_id,

          coa.code AS ledger_code,

          coa.name AS ledger_name,

          coa.currency,

          COALESCE(
              (
                  SELECT SUM(gle.debit - gle.credit)
                  FROM general_ledger_entries gle
                  WHERE gle.account_id = blm.ledger_account_id
              ),
              0
          ) AS balance

      FROM bank_ledger_mapping blm

      LEFT JOIN chart_of_accounts coa
             ON coa.id = blm.ledger_account_id

      LEFT JOIN ${inventoryDb}.bank_details cbd
             ON cbd.bank_key = blm.bank_id
            AND (cbd.active_status = 1 OR cbd.active_status IS NULL)

      LEFT JOIN ${userDb}.bank_master bm
             ON bm.bank_key = blm.bank_id
            AND (bm.delete_flag = 0 OR bm.delete_flag IS NULL)

      WHERE blm.is_default = 1

      ORDER BY bank_name
      `,
    );

    return rows.map((row: any) => ({
      bank_id: Number(row.bank_id),
      bank_name: row.bank_name,
      swift_code: row.swift_code,

      ledger_account_id: Number(row.ledger_account_id),

      ledger_code: row.ledger_code,

      ledger_name: row.ledger_name,

      currency: row.currency,

      balance: Number(row.balance || 0),
    }));
  }

  async getLedgerByBankId(bankId: number): Promise<any> {
    if (!bankId) {
      throw new BadRequestException('Bank ID is required');
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        blm.bank_id,
        blm.ledger_account_id,
        coa.code AS ledger_code,
        coa.name AS ledger_name
      FROM bank_ledger_mapping blm
      LEFT JOIN chart_of_accounts coa ON coa.id = blm.ledger_account_id
      WHERE blm.bank_id = ?
        AND blm.is_default = 1
      LIMIT 1
      `,
      [bankId],
    );

    if (!rows || rows.length === 0) {
      throw new NotFoundException(`Bank ledger mapping not found for bank_id: ${bankId}`);
    }

    const result = rows[0];

    return {
      bank_id: Number(result.bank_id),
      ledger_account_id: Number(result.ledger_account_id),
      ledger_code: result.ledger_code,
      ledger_name: result.ledger_name,
    };
  }
}
