import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BankLedgerRepository } from '../repositories/bank-ledger.repository';
import { BankLedgerMapping } from '../../entities/bank-ledger-mapping.entity';

export interface BankConfigurationResult {
  bankId: number;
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
    @InjectDataSource() private readonly accountsDataSource: DataSource,
  ) {}

  private get userDbName(): string {
    return String((this.usersDataSource.options as any).database || '');
  }

  private async getCompanyBankDetails(bankId: number): Promise<any | null> {
    try {
      const sql = `
        SELECT
          cbd.company_bank_details_key,
          cbd.bank_key,
          COALESCE(cbd.bank_name, bm.bank_name, 'Unknown Bank') AS bank_name,
          cbd.bank_br_name,
          cbd.account_no,
          cbd.account_holder_name,
          cbd.swift_code,
          cbd.ifsc,
          cbd.ad_code,
          cbd.bsr_code,
          cbd.address,
          cbd.currency_key
        FROM ${this.userDbName}.company_bank_details cbd
        LEFT JOIN ${this.userDbName}.bank_master bm ON bm.bank_key = cbd.bank_key
        WHERE cbd.bank_key = ?
          AND bm.active_status = 1
          AND bm.delete_flag = 0
        LIMIT 1
      `;

      const rows: any[] = await this.usersDataSource.manager.query(sql, [bankId]);
      return rows.length > 0 ? rows[0] : null;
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
          AND active_status = 1
          AND delete_flag = 0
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
        'SELECT id, slip_module, template_uid FROM bank_slip_templates WHERE bank_id = ? LIMIT 1',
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
    const [companyBankDetails, ledgerMapping, slipTemplate] = await Promise.all([
      this.getCompanyBankDetails(bankId),
      this.getLedgerMapping(bankId),
      this.getBankSlipTemplate(bankId),
    ]);

    const bankName = companyBankDetails?.bank_name ?? (await this.getBankMasterName(bankId));
    const hasCompanyBank = !!companyBankDetails;
    const hasLedgerMapping = !!ledgerMapping;
    const hasSlipTemplate = !!slipTemplate;
    const configurationErrors = this.buildConfigurationErrors(
      hasCompanyBank,
      hasLedgerMapping,
      hasSlipTemplate,
    );

    return {
      bankId,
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
}
