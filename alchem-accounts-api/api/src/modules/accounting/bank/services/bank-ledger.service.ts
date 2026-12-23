import {
  Injectable,
  NotFoundException,
  InternalServerErrorException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BankLedgerRepository } from '../repositories/bank-ledger.repository';

@Injectable()
export class BankLedgerService {
  private readonly logger = new Logger(BankLedgerService.name);

  constructor(
    private readonly repo: BankLedgerRepository,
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

  async list() {
    return this.listMappings();
  }

  async listMappings() {
    const mappings = await this.repo.findAll();
    const result: any[] = [];

    for (const mapping of mappings) {
      // bank_details is in inventory DB; bank_master is in users DB
      const bankInfoRows: any[] = await this.inventoryDataSource.manager.query(
        `SELECT
           bd.account_number,
           bd.account_holder_name,
           bd.bank_branch_name,
           bd.bank_key
         FROM ${this.inventoryDbName}.bank_details bd
         WHERE bd.bank_key = ?
           AND bd.module_key = 0
           AND bd.module_name = 'BENEFICIARY'
           AND (bd.active_status = 1 OR bd.active_status IS NULL)
         LIMIT 1`,
        [mapping.bankId],
      );

      const bankInfo = bankInfoRows.length > 0 ? bankInfoRows[0] : null;

      let bankName = `Bank ${mapping.bankId}`;
      if (bankInfo) {
        const nameRows: any[] = await this.usersDataSource.manager.query(
          `SELECT bank_name FROM ${this.userDbName}.bank_master
           WHERE bank_key = ? AND (delete_flag = 0 OR delete_flag IS NULL)
           LIMIT 1`,
          [bankInfo.bank_key],
        );
        if (nameRows.length > 0) {
          bankName = nameRows[0].bank_name;
        }
      }

      result.push({
        id: mapping.id,
        bank_id: mapping.bankId,
        bank_name: bankName,
        account_number: bankInfo?.account_number ?? '',
        account_holder: bankInfo?.account_holder_name ?? '',
        branch: bankInfo?.bank_branch_name ?? '',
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
    const mappedRows: any[] = await this.accountsDataSource.manager.query(
      'SELECT ledger_account_id FROM bank_ledger_mapping',
    );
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
    // bank_details in inventory, bank_master in users
    const allBanks = await this.inventoryDataSource.manager.query(
      `SELECT
        bd.bank_details_key AS id,
        bd.bank_key,
        bd.swift_code,
        bd.account_number,
        bd.account_holder_name AS account_holder,
        bd.bank_branch_name AS branch,
        bd.bank_currency,
        bd.active_status
      FROM ${this.inventoryDbName}.bank_details bd
      WHERE bd.module_key = 0
        AND bd.module_name = 'BENEFICIARY'
        AND (bd.active_status = 1 OR bd.active_status IS NULL)
      ORDER BY bd.bank_key`,
    );

    const banks: any[] = [];

    for (const row of allBanks) {
      let bankName = `Bank ${row.bank_key}`;

      const nameRows: any[] = await this.usersDataSource.manager.query(
        `SELECT bank_name FROM ${this.userDbName}.bank_master
         WHERE bank_key = ? AND (delete_flag = 0 OR delete_flag IS NULL)
         LIMIT 1`,
        [row.bank_key],
      );
      if (nameRows.length > 0) {
        bankName = nameRows[0].bank_name;
      }

      let currency_code = '';
      let currency_key: number | null = null;
      const raw = row.bank_currency != null ? String(row.bank_currency).trim() : '';

      if (raw) {
        if (/^\d+$/.test(raw)) {
          currency_key = Number(raw);
          const cur: any[] = await this.usersDataSource.manager.query(
            `SELECT currency_code FROM ${this.userDbName}.currency_master
             WHERE currency_key = ?
               AND (delete_flag = 0 OR delete_flag IS NULL)
             LIMIT 1`,
            [currency_key],
          );
          currency_code = cur[0]?.currency_code ?? '';
        } else {
          currency_code = raw;
        }
      }

      const accountId = Number(row.id);
      const mapping = await this.repo.findByBankId(accountId);

      banks.push({
        bank_id: accountId,
        bank_details_key: accountId,
        bank_name: bankName,
        swift_code: row.swift_code || '',
        account_number: row.account_number || '',
        account_holder: row.account_holder || '',
        branch: row.branch || '',
        bank_currency: currency_code,
        currency_code,
        currency_key,
        status: row.active_status ? 'active' : 'inactive',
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
        await this.accountsDataSource.manager.query(
          `INSERT INTO bank_slip_template_assignments (template_id, bank_id)
           SELECT ?, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM bank_slip_template_assignments
             WHERE template_id = ? AND bank_id = ?
           )`,
          [templateId, bankId, templateId, bankId],
        );
      }
      return { message: 'Slip templates assigned' };
    } catch (error) {
      this.logger.error('Failed to assign slip templates', error);
      throw new InternalServerErrorException('Failed to assign slip templates');
    }
  }
}