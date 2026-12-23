import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BankMappingResponseDto } from '../dto/bank-mapping-response.dto';

@Injectable()
export class ARBankRepository {
  constructor(private readonly dataSource: DataSource) {}

  async getMappedBanks(): Promise<BankMappingResponseDto[]> {
    const rows = await this.dataSource.query(
      `
      SELECT
          blm.bank_id,
          coa.name AS bank_name,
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

      -- INNER JOIN ensures only mapped accounts that actively exist in Chart of Accounts are returned
      INNER JOIN chart_of_accounts coa
              ON coa.id = blm.ledger_account_id
            AND coa.is_active = 1

      WHERE blm.is_default = 1
        AND blm.bank_id IS NOT NULL

      ORDER BY coa.name ASC
      `,
    );

    return rows.map((row: any) => ({
      bank_id: Number(row.bank_id),
      bank_name: row.bank_name,
      swift_code: null,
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

  // add inside ARBankRepository
  async getCashLedgers(): Promise<
    {
      ledger_account_id: number;
      ledger_code: string;
      ledger_name: string;
      currency: string;
      balance: number;
      is_default: boolean;
    }[]
  > {
    const rows = await this.dataSource.query(`
      SELECT
        coa.id AS ledger_account_id,
        coa.code AS ledger_code,
        coa.name AS ledger_name,
        coa.currency,
        coa.is_default_control,
        COALESCE((
          SELECT SUM(gle.debit - gle.credit)
          FROM general_ledger_entries gle
          WHERE gle.account_id = coa.id
        ), 0) AS balance
      FROM chart_of_accounts coa
      WHERE coa.is_group = 0
        AND coa.allow_posting = 1
        AND coa.is_active = 1
        AND UPPER(coa.account_type) = 'ASSET'
        AND LOWER(coa.name) LIKE '%cash%'
        AND LOWER(coa.name) NOT LIKE '%bank%'
      ORDER BY coa.is_default_control DESC, coa.name ASC
    `);

    return rows.map((r: any) => ({
      ledger_account_id: Number(r.ledger_account_id),
      ledger_code: r.ledger_code,
      ledger_name: r.ledger_name,
      currency: r.currency,
      balance: Number(r.balance || 0),
      is_default: Number(r.is_default_control) === 1,
    }));
  }

  /**
   * Explicit id -> validated against the cash-ledger list.
   * No id    -> default cash ledger, or the only cash ledger.
   */
  async resolveCashLedgerId(requestedId?: number | null): Promise<number> {
    const ledgers = await this.getCashLedgers();

    if (requestedId) {
      const match = ledgers.find((l) => l.ledger_account_id === Number(requestedId));
      if (!match) {
        throw new BadRequestException('Selected ledger is not a valid active Cash ledger.');
      }
      return match.ledger_account_id;
    }

    if (ledgers.length === 0) {
      throw new BadRequestException(
        'No Cash ledger found in Chart of Accounts (active, postable asset account with "Cash" in its name).',
      );
    }

    const chosen = ledgers.find((l) => l.is_default) ?? (ledgers.length === 1 ? ledgers[0] : null);
    if (!chosen) {
      throw new BadRequestException('Multiple Cash ledgers found. Please select the Cash ledger.');
    }
    return chosen.ledger_account_id;
  }
}
