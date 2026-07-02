import { Injectable, NotFoundException, InternalServerErrorException, Logger, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BankLedgerRepository } from '../repositories/bank-ledger.repository';

@Injectable()
export class BankLedgerService {
  private readonly logger = new Logger(BankLedgerService.name);

  constructor(
    private readonly repo: BankLedgerRepository,
    @InjectDataSource('users') private readonly usersDataSource: DataSource,
    @InjectDataSource() private readonly accountsDataSource: DataSource,
  ) {}

  private get userDbName(): string {
    return String((this.usersDataSource.options as any).database || '');
  }

  async list() {
    return this.listMappings();
  }

  async listMappings() {
    const mappings = await this.repo.findAll();
    const result: any[] = [];

    for (const mapping of mappings) {
      const bankInfoRows: any[] = await this.usersDataSource.manager.query(
        `SELECT COALESCE(bm.bank_name, 'Unknown') AS bank_name, cbd.account_no, cbd.account_holder_name, cbd.bank_br_name
         FROM ${this.userDbName}.company_bank_details cbd
         LEFT JOIN ${this.userDbName}.bank_master bm ON bm.bank_key = cbd.bank_key
         WHERE cbd.bank_key = ?
         LIMIT 1`,
        [mapping.bankId],
      );

      const bankInfo = bankInfoRows.length > 0 ? bankInfoRows[0] : null;
      result.push({
        id: mapping.id,
        bank_id: mapping.bankId,
        bank_name: bankInfo?.bank_name ?? `Bank ${mapping.bankId}`,
        account_number: bankInfo?.account_no ?? '',
        account_holder: bankInfo?.account_holder_name ?? '',
        branch: bankInfo?.bank_br_name ?? '',
        ledger_account_id: mapping.ledgerAccountId,
        ledger_code: mapping.ledgerAccount?.code ?? null,
        ledger_name: mapping.ledgerAccount?.name ?? null,
        is_default: mapping.isDefault,
        created_at: mapping.createdAt?.toISOString() ?? null,
        updated_at: mapping.updatedAt?.toISOString() ?? null,
      });
    }

    return result;
  }

  async createOrUpdate(bankId: number, ledgerAccountId: number, isDefault = true) {
    if (!bankId || !ledgerAccountId) {
      throw new BadRequestException('bankId and ledgerAccountId are required');
    }

    const existingRows: any[] = await this.accountsDataSource.manager.query(
      'SELECT id FROM bank_ledger_mapping WHERE bank_id = ? AND ledger_account_id = ? LIMIT 1',
      [bankId, ledgerAccountId],
    );

    if (existingRows.length > 0) {
      const mappingId = existingRows[0].id;
      await this.accountsDataSource.manager.query(
        'UPDATE bank_ledger_mapping SET is_default = ? WHERE id = ?',
        [isDefault ? 1 : 0, mappingId],
      );
      return this.repo.findByBankId(bankId);
    }

    return this.repo.create({ bankId, ledgerAccountId, isDefault } as any);
  }

  async getUnmappedBankAccounts() {
    const mappedRows: any[] = await this.accountsDataSource.manager.query('SELECT ledger_account_id FROM bank_ledger_mapping');
    const mappedLedgerIds = new Set(mappedRows.map((row) => Number(row.ledger_account_id)));

    const accounts: any[] = await this.accountsDataSource.manager.query(
      'SELECT id, code, name, account_type FROM chart_of_accounts WHERE parent_id = ? AND allow_posting = 1 AND is_active = 1 ORDER BY code',
      [5],
    );

    return accounts
      .filter((acc) => !mappedLedgerIds.has(Number(acc.id)))
      .map((acc) => ({
        id: acc.id,
        code: acc.code,
        name: acc.name,
        account_type: acc.account_type,
      }));
  }

  async getBanksWithLedger() {
    const allBanks: any[] = await this.usersDataSource.manager.query(
      `SELECT cbd.company_bank_details_key AS id,
              cbd.bank_key,
              COALESCE(bm.bank_name, 'Unknown Bank') AS bank_name,
              cbd.swift_code,
              cbd.account_no AS account_number,
              cbd.account_holder_name AS account_holder,
              cbd.bank_br_name AS branch
         FROM ${this.userDbName}.company_bank_details cbd
         LEFT JOIN ${this.userDbName}.bank_master bm ON bm.bank_key = cbd.bank_key
         WHERE bm.active_status = 1 AND bm.delete_flag = 0
         ORDER BY bm.bank_name`,
      [],
    );

    const banks: any[] = [];
    for (const row of allBanks) {
      const mapping = await this.repo.findByBankId(row.bank_key);
      banks.push({
        bank_id: row.bank_key,
        bank_name: row.bank_name,
        swift_code: row.swift_code || '',
        account_number: row.account_number || '',
        account_holder: row.account_holder || '',
        branch: row.branch || '',
        status: 'active',
        ledger_account_id: mapping?.ledgerAccountId ?? null,
        ledger_code: mapping?.ledgerAccount?.code ?? null,
        ledger_name: mapping?.ledgerAccount?.name ?? null,
      });
    }

    return banks;
  }

  async assignSlipTemplates(bankId: number, templateIds: number[]) {
    if (!bankId || !Array.isArray(templateIds) || templateIds.length === 0) {
      throw new BadRequestException('bank_id and template_ids are required');
    }

    try {
      for (const templateId of templateIds) {
        await this.accountsDataSource.manager.query('UPDATE bank_slip_templates SET bank_id = ? WHERE id = ?', [bankId, templateId]);
      }
      return { message: 'Slip templates assigned' };
    } catch (error) {
      this.logger.error('Failed to assign slip templates', error);
      throw new InternalServerErrorException('Failed to assign slip templates');
    }
  }
}
