import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BankMappingResponseDto } from '../dto/bank-mapping-response.dto';

@Injectable()
export class ARBankRepository {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getMappedBanks(): Promise<BankMappingResponseDto[]> {

    const userDb =
      process.env.USER_DB_NAME ||
      process.env.MAIN_USER_DB_NAME;

    const rows = await this.dataSource.query(
      `
      SELECT DISTINCT

          blm.bank_id,

          COALESCE(
              cbd.bank_name,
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

      LEFT JOIN ${userDb}.company_bank_details cbd

             ON cbd.bank_key = blm.bank_id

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
}