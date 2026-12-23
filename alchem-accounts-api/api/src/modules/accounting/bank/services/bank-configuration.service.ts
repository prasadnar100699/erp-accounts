import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BankLedgerRepository } from '../repositories/bank-ledger.repository';
import { BankLedgerMapping } from '../../entities/bank-ledger-mapping.entity';

export interface BankConfigurationResult {
  bankId: number;
  bankDetailsKey: number | null;
  bankName: string | null;
  ledgerAccountId: number | null;
  ledgerCode: string | null;
  ledgerName: string | null;
  hasCompanyBank: boolean;
  hasLedgerMapping: boolean;
  hasSlipTemplate: boolean;
  apReady: boolean;
  configurationErrors: string[];
}

@Injectable()
export class BankConfigurationService {
  constructor(
    private readonly bankLedgerRepo: BankLedgerRepository,
    @InjectDataSource('users') private readonly usersDataSource: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDataSource: DataSource,
    @InjectDataSource() private readonly accountsDataSource: DataSource,
  ) {}

  private get userDbName(): string {
    return String((this.usersDataSource.options as any).database || '');
  }

  private get inventoryDbName(): string {
    return String((this.inventoryDataSource.options as any).database || '');
  }

  /**
   * Load company bank details from inventory.bank_details
   * (joined with users.bank_master for the name).
   */
  private async getCompanyBankDetails(bankId: number): Promise<any | null> {
    try {
      const sql = `
        SELECT
          bd.bank_details_key,
          bd.bank_key,
          bd.bank_branch_name,
          bd.account_number,
          bd.account_holder_name,
          bd.swift_code,
          bd.ifsc_code,
          bd.iban_code,
          bd.bank_address,
          bd.bank_currency,
          bd.company_key,
          bd.is_primary,
          bd.active_status
        FROM ${this.inventoryDbName}.bank_details bd
        WHERE bd.bank_details_key = ?
          AND bd.module_key = 0
          AND bd.module_name = 'BENEFICIARY'
          AND (bd.active_status = 1 OR bd.active_status IS NULL)
        LIMIT 1
      `;

      const rows: any[] = await this.inventoryDataSource.manager.query(sql, [bankId]);
      if (rows.length === 0) return null;

      const row = rows[0];
      // Enrich with bank_name from users.bank_master
        const nameRows: any[] = await this.usersDataSource.manager.query(
          `SELECT bank_name
           FROM ${this.userDbName}.bank_master
           WHERE bank_key = ?
             AND (active_status = 1 OR active_status IS NULL)
             AND (delete_flag = 0 OR delete_flag IS NULL)
           LIMIT 1`,
          [row.bank_key],
      );
      row.bank_name = nameRows.length > 0 ? nameRows[0].bank_name : 'Unknown Bank';
      return row;
    } catch (error) {
      throw new InternalServerErrorException('Failed to load company bank details');
    }
  }

  private async getBankMasterName(bankId: number): Promise<string | null> {
    try {
      const sql = `
        SELECT bank_name
        FROM ${this.userDbName}.bank_master
        WHERE bank_key = ?
          AND (active_status = 1 OR active_status IS NULL)
          AND (delete_flag = 0 OR delete_flag IS NULL)
        LIMIT 1
      `;
      const rows: any[] = await this.usersDataSource.manager.query(sql, [bankId]);
      return rows.length > 0 ? rows[0].bank_name : null;
    } catch (error) {
      throw new InternalServerErrorException('Failed to load bank master details');
    }
  }

  async getLedgerMapping(bankId: number): Promise<BankLedgerMapping | null> {
    return this.bankLedgerRepo.findByBankId(bankId);
  }

  async getBankSlipTemplate(bankId: number): Promise<any | null> {
    try {
      const rows: any[] = await this.accountsDataSource.manager.query(
        `SELECT t.id, t.slip_module, t.template_uid
         FROM bank_slip_templates t
         INNER JOIN bank_slip_template_assignments a ON a.template_id = t.id
         WHERE a.bank_id = ?
         ORDER BY a.created_at ASC
         LIMIT 1`,
        [bankId],
      );
      return rows.length > 0 ? rows[0] : null;
    } catch (error) {
      throw new InternalServerErrorException('Failed to load bank slip template');
    }
  }

  private buildConfigurationErrors(
    hasCompanyBank: boolean,
    hasLedgerMapping: boolean,
    hasSlipTemplate: boolean,
  ): string[] {
    const errors: string[] = [];
    if (!hasCompanyBank) {
      errors.push('Company bank not configured');
    }
    if (!hasLedgerMapping) {
      errors.push('Bank ledger mapping missing');
    }
    if (!hasSlipTemplate) {
      errors.push('Bank slip template missing');
    }
    return errors;
  }

  async getBankConfiguration(bankId: number): Promise<BankConfigurationResult> {
    const companyBank = await this.getCompanyBankByBankKey(bankId);
    const detailsKey: number | null = companyBank?.bank_details_key ?? null;

    const [ledgerMapping, slipTemplate, bankName] = await Promise.all([
      detailsKey ? this.getLedgerMapping(Number(detailsKey)) : null,
      detailsKey ? this.getBankSlipTemplate(Number(detailsKey)) : null,
      this.getBankMasterName(bankId),
    ]);

    const hasCompanyBank = !!companyBank;
    const hasLedgerMapping = !!ledgerMapping;
    const hasSlipTemplate = !!slipTemplate;
    const configurationErrors = this.buildConfigurationErrors(
      hasCompanyBank, hasLedgerMapping, hasSlipTemplate,
    );

    return {
      bankId, // still bank_master.bank_key
      bankDetailsKey: detailsKey != null ? Number(detailsKey) : null,
      bankName,
      ledgerAccountId: ledgerMapping?.ledgerAccountId ?? null,
      ledgerCode: ledgerMapping?.ledgerAccount?.code ?? null,
      ledgerName: ledgerMapping?.ledgerAccount?.name ?? null,
      hasCompanyBank,
      hasLedgerMapping,
      hasSlipTemplate,
      apReady: configurationErrors.length === 0,
      configurationErrors,
    };
  }

  async resolveBankFromLedger(ledgerAccountId: number): Promise<number> {
    if (!ledgerAccountId) {
      throw new BadRequestException('ledger_account_id is required');
    }

    const mapping = await this.bankLedgerRepo.findByLedgerAccountId(ledgerAccountId);
    if (!mapping) {
      throw new BadRequestException('No bank ledger mapping found for ledger account');
    }

    const config = await this.getBankConfiguration(mapping.bankId);
    if (!config.hasCompanyBank) {
      throw new BadRequestException('Company bank not configured for mapped bank');
    }

    return config.bankId;
  }

  private async getCompanyBankByBankKey(bankKey: number): Promise<any | null> {
    const rows: any[] = await this.inventoryDataSource.manager.query(
      `SELECT bd.bank_details_key, bd.bank_key, bd.bank_branch_name, bd.account_number,
              bd.account_holder_name, bd.swift_code, bd.iban_code, bd.bank_address,
              bd.bank_currency, bd.company_key
      FROM ${this.inventoryDbName}.bank_details bd
      WHERE bd.bank_key = ?
        AND bd.module_key = 0
        AND bd.module_name = 'BENEFICIARY'
        AND (bd.active_status = 1 OR bd.active_status IS NULL)
      ORDER BY bd.is_primary DESC, bd.bank_details_key ASC
      LIMIT 1`,
      [bankKey],
    );
    return rows[0] ?? null;
  }
}
