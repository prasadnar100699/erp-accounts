// src/modules/accounting/bank/services/company-bank.service.ts
import {
  Injectable,
  HttpException,
  NotFoundException,
  Logger,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { BankDetailsRepository } from '../repositories/bank-details.repository';
import { BankLedgerRepository } from '../repositories/bank-ledger.repository';
import { CoaService } from '../../coa/services/coa.service';
import { COA_CURRENCY } from '../../coa/constants/coa.constants';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { CoaRepository } from '../../coa/repositories/coa.repository';

interface CompanyBankListItem {
  bank_id: number;
  bank_key: number;
  bank_details_key: number;
  bank_name: string;
  swift_code: string;
  account_number: string;
  account_holder: string;
  branch: string;
  ifsc: string;
  iban_code: string;
  address: string;
  email: string;
  contact: string;
  bank_currency: string;
  currency_code: string;
  currency_key: number | null;
  is_primary: boolean;
  company_key: number;
  status: string;
  ledger_account_id: number | null;
  ledger_name: string | null;
  ledger_code: string | null;
  slip_template_id: number | null;
  slip_template_name: string | null;
  ready_for_payment: boolean;
  missing_ledger: boolean;
  missing_template: boolean;
}

@Injectable()
export class CompanyBankService {
  private readonly logger = new Logger(CompanyBankService.name);

  constructor(
    private readonly repo: BankDetailsRepository,
    private readonly bankLedgerRepo: BankLedgerRepository,
    private readonly coaService: CoaService,
    private readonly coaRepo: CoaRepository,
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

  private async resolveBankCurrency(value: unknown): Promise<string> {
    const raw = String(value ?? '').trim();
    if (!raw) throw new BadRequestException('bank_currency is required');

    if (!/^\d+$/.test(raw)) return raw;

    const rows: any[] = await this.usersDataSource.manager.query(
      `SELECT currency_code
       FROM ${this.userDbName}.currency_master
       WHERE currency_key = ?
         AND (delete_flag = 0 OR delete_flag IS NULL)
       LIMIT 1`,
      [Number(raw)],
    );
    const code = String(rows[0]?.currency_code ?? '').trim();
    if (!code) {
      throw new BadRequestException('bank_currency must be a valid currency code');
    }
    return code;
  }

  async list(companyKey?: number): Promise<CompanyBankListItem[]> {
    try {
      // 1. Fetch bank details joined directly with bank_master in one query
      const sql = `
        SELECT
          bd.bank_details_key AS id,
          bd.bank_key,
          bm.bank_name,
          bd.swift_code,
          bd.account_number,
          bd.account_holder_name AS account_holder,
          bd.bank_branch_name AS branch,
          bd.ifsc_code AS ifsc,
          bd.iban_code,
          bd.bank_address AS address,
          bd.email,
          bd.contact,
          bd.bank_currency,
          bd.is_primary,
          bd.company_key,
          bd.active_status,
          bd.module_key,
          bd.module_name
        FROM ${this.inventoryDbName}.bank_details bd
        INNER JOIN ${this.userDbName}.bank_master bm 
              ON bm.bank_key = bd.bank_key
              AND (bm.active_status = 1 OR bm.active_status IS NULL)
              AND (bm.delete_flag = 0 OR bm.delete_flag IS NULL)
        WHERE bd.module_key = 0
          AND bd.module_name = 'BENEFICIARY'
          ${companyKey != null ? 'AND bd.company_key = ?' : ''}
        ORDER BY bd.bank_key ASC
      `;

      const params = companyKey != null ? [companyKey] : [];
      const rows: any[] = await this.inventoryDataSource.manager.query(sql, params);

      if (!rows.length) {
        return [];
      }

      const accountIds = rows.map((r) => Number(r.id));

      // 2. Pre-fetch currencies in bulk (avoids N queries)
      const currencies: any[] = await this.usersDataSource.manager.query(
        `SELECT currency_key, currency_code 
        FROM ${this.userDbName}.currency_master 
        WHERE (delete_flag = 0 OR delete_flag IS NULL)`
      );
      const currencyByKey = new Map<number, string>(currencies.map((c) => [Number(c.currency_key), c.currency_code]));
      const currencyByCode = new Map<string, number>(currencies.map((c) => [c.currency_code.toUpperCase(), Number(c.currency_key)]));

      // 3. Pre-fetch template assignments in bulk (avoids N queries)
      const placeholders = accountIds.map(() => '?').join(',');
      const slipRows: any[] = await this.accountsDataSource.manager.query(
        `SELECT a.bank_id, t.id AS template_id, t.slip_module, t.template_uid
        FROM bank_slip_template_assignments a
        INNER JOIN bank_slip_templates t ON a.template_id = t.id
        WHERE a.bank_id IN (${placeholders})
        ORDER BY a.created_at ASC`,
        accountIds
      );

      const templateMap = new Map<number, { id: number; name: string }>();
      for (const tpl of slipRows) {
        if (!templateMap.has(tpl.bank_id)) {
          templateMap.set(tpl.bank_id, {
            id: tpl.template_id,
            name: tpl.slip_module ? String(tpl.slip_module).split('.').pop()! : tpl.template_uid,
          });
        }
      }

      // 4. Transform and assemble rows
      const results: CompanyBankListItem[] = [];

      for (const row of rows) {
        const accountId = Number(row.id);
        const bank_key = Number(row.bank_key);
        const bank_name = row.bank_name || 'Unknown Bank';

        // Currency resolution
        const rawCurrency = String(row.bank_currency ?? '').trim();
        let currency_key: number | null = null;
        let currency_code = '';

        if (/^\d+$/.test(rawCurrency)) {
          currency_key = Number(rawCurrency);
          currency_code = currencyByKey.get(currency_key) || '';
        } else if (rawCurrency) {
          currency_code = rawCurrency;
          currency_key = currencyByCode.get(currency_code.toUpperCase()) ?? null;
        }

        // Ledger mapping lookup
        const ledgerMapping: any = await this.bankLedgerRepo.findByBankId(accountId);

        let ledger_account_id: number | null = null;
        let ledger_name: string | null = null;
        let ledger_code: string | null = null;

        if (ledgerMapping) {
          ledger_account_id =
            ledgerMapping.ledgerAccountId ??
            ledgerMapping.ledger_account_id ??
            ledgerMapping.ledger_account?.id ??
            null;
          ledger_name =
            ledgerMapping.ledgerAccount?.name ??
            ledgerMapping.ledger_account?.name ??
            null;
          ledger_code =
            ledgerMapping.ledgerAccount?.code ??
            ledgerMapping.ledger_account?.code ??
            null;
        }

        // Slip template lookup
        const tpl = templateMap.get(accountId);
        const slip_template_id = tpl?.id ?? null;
        const slip_template_name = tpl?.name ?? null;

        const missing_ledger = ledgerMapping == null;
        const missing_template = slip_template_id == null;
        const ready_for_payment = !missing_ledger && !missing_template;

        results.push({
          bank_id: accountId,
          bank_key,
          bank_details_key: accountId,
          bank_name,

          swift_code: row.swift_code || '',
          account_number: row.account_number || '',
          account_holder: row.account_holder || '',
          branch: row.branch || '',

          ifsc: row.ifsc || '',
          iban_code: row.iban_code || '',
          address: row.address || '',
          email: row.email || '',
          contact: row.contact || '',

          bank_currency: currency_code,
          currency_code,
          currency_key,
          is_primary: !!row.is_primary,
          company_key: Number(row.company_key),

          status: row.active_status ? 'active' : 'inactive',

          ledger_account_id,
          ledger_name,
          ledger_code,

          slip_template_id,
          slip_template_name,

          ready_for_payment,
          missing_ledger,
          missing_template,
        });
      }

      return results;
    } catch (err) {
      this.logger.error('Failed to fetch banks', err);
      throw new InternalServerErrorException('Failed to fetch banks');
    }
  }

  /**
   * Creates (or resolves) the ledger to map a bank to.
   * - If `ledgerAccountId` is already given, that wins (an existing ledger is being assigned).
   * - Else if `newLedger` describes a ledger to create, it is created under 1120 - Bank Accounts.
   * - Else null (caller decides whether that's acceptable).
   */
  private async resolveOrCreateLedgerAccountId(
    bankId: number,
    ledgerAccountId: number | null | undefined,
    newLedger: { code?: string; name?: string; description?: string; parent_id?: number } | undefined,
  ): Promise<number | null> {
    if (ledgerAccountId) return ledgerAccountId;

    if (!newLedger || !newLedger.name) return null;
    if (!newLedger.code?.trim()) {
      throw new BadRequestException('Ledger code is required');
    }

    const parentId = newLedger.parent_id ?? 5;
    const parentAccount = await this.coaRepo.findOne(parentId);
    if (!parentAccount) {
      throw new BadRequestException(
        `Parent account ID ${parentId} not found.`,
      );
    }
    if (!(parentAccount as any).is_group) {
      throw new BadRequestException('Ledger parent must be a group account');
    }

    const coaCreate: any = {
      code: newLedger.code.trim(),
      name: newLedger.name,
      description: newLedger.description || null,
      account_type: parentAccount.account_type,
      normal_balance: (parentAccount as any).normal_balance || null,
      is_group: false,
      parent_id: parentId,
      currency: COA_CURRENCY,
      allow_posting: true,
    };

    const newAccount = await this.coaService.create(coaCreate as any);

    // COA creation can return a pending-approval request instead of an account.
    // A bank mapping requires a real ledger ID, so do not map a pending request.
    if (!('id' in newAccount)) {
      if (newAccount.pending_approval) return null;
      throw new InternalServerErrorException(
        'COA creation did not return a ledger account.',
      );
    }

    return newAccount.id;
  }

  private async upsertLedgerMapping(accountsRunner: QueryRunner, bankId: number, ledgerAccountId: number) {
    const existing = await accountsRunner.query(
      `SELECT id FROM bank_ledger_mapping WHERE bank_id = ? LIMIT 1`,
      [bankId],
    );

    if (existing && existing.length > 0) {
      await accountsRunner.query(
        `UPDATE bank_ledger_mapping SET ledger_account_id = ?, is_default = 1 WHERE bank_id = ?`,
        [ledgerAccountId, bankId],
      );
    } else {
      await accountsRunner.query(
        `INSERT INTO bank_ledger_mapping (bank_id, ledger_account_id, is_default) VALUES (?, ?, 1)`,
        [bankId, ledgerAccountId],
      );
    }
  }

  private async replaceSlipTemplateAssignments(
    accountsRunner: QueryRunner,
    bankId: number,
    templateIds: number[] | undefined,
  ) {
    if (templateIds === undefined) return; // not provided -> leave assignments untouched
    await accountsRunner.query(`DELETE FROM bank_slip_template_assignments WHERE bank_id = ?`, [bankId]);
    if (Array.isArray(templateIds)) {
      for (const templateId of templateIds) {
        await accountsRunner.query(`INSERT INTO bank_slip_template_assignments (template_id, bank_id) VALUES (?, ?)`, [
          templateId,
          bankId,
        ]);
      }
    }
  }

  async create(dto: any) {
    const logger = this.logger;

    if (!dto.company_key) {
      throw new BadRequestException('company_key is required');
    }
    const moduleKey = 0;
    const moduleName = 'BENEFICIARY';
    const bankCurrency = await this.resolveBankCurrency(dto.bank_currency);
    if (!dto.account_number || !dto.account_holder_name || !dto.bank_branch_name) {
      throw new BadRequestException('Account number, holder name, and branch name are required');
    }

    const inventoryRunner: QueryRunner = this.inventoryDataSource.createQueryRunner();
    const accountsRunner: QueryRunner = this.accountsDataSource.createQueryRunner();

    try {
      await inventoryRunner.connect();
      await accountsRunner.connect();
      await inventoryRunner.startTransaction();
      await accountsRunner.startTransaction();

      const insertSql = `
        INSERT INTO ${this.inventoryDbName}.bank_details
        (module_key, module_name, bank_key, bank_branch_name, bank_address,
         account_holder_name, email, contact, account_number, ifsc_code, swift_code, iban_code,
         bank_currency, is_primary, company_key, active_status,
         is_verified_and_approved, include_in_invoice)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const insertParams = [
        moduleKey,
        moduleName,
        dto.bank_key ?? null,
        dto.bank_branch_name || null,
        dto.bank_address || null,
        dto.account_holder_name || null,
        dto.email || null,
        dto.contact || null,
        dto.account_number || null,
        dto.ifsc_code || null,
        dto.swift_code || null,
        dto.iban_code || null,
        bankCurrency,
        dto.is_primary ? 1 : 0,
        dto.company_key,
        dto.active_status === false ? 0 : 1,
        dto.is_verified_and_approved ? 1 : 0,
        dto.include_in_invoice != null ? (dto.include_in_invoice ? 1 : 0) : null,
      ];

      await inventoryRunner.query(insertSql, insertParams);

      const selectSql = `
        SELECT bank_details_key, bank_key
        FROM ${this.inventoryDbName}.bank_details
        WHERE company_key = ? AND account_number = ?
        ORDER BY bank_details_key DESC LIMIT 1
      `;
      const rows = await inventoryRunner.query(selectSql, [dto.company_key, dto.account_number]);
      const createdRow = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;

      if (!createdRow) {
        throw new InternalServerErrorException('Failed to retrieve created bank record');
      }

      await inventoryRunner.commitTransaction();

      const bank_id = Number(createdRow.bank_details_key);
      const bank_key = Number(createdRow.bank_key);

      // ── Ledger: assign existing OR create new — fully optional/flexible ──
      const ledger_account_id = await this.resolveOrCreateLedgerAccountId(
        bank_id,
        dto.ledger_account_id,
        dto.new_ledger,
      );

      if (ledger_account_id) {
        await this.upsertLedgerMapping(accountsRunner, bank_id, ledger_account_id);
        logger.log(`Bank-ledger mapping ready: bank_id=${bank_id}, ledger_account_id=${ledger_account_id}`);
      }

      // ── Slip templates: optional, flexible many-to-one assignment ────────
      await this.replaceSlipTemplateAssignments(accountsRunner, bank_id, dto.slip_template_ids);

      await accountsRunner.commitTransaction();

      const response = {
        bank_details_key: Number(createdRow.bank_details_key),
        bank_key,
        bank_id,
        bank_branch_name: dto.bank_branch_name,
        account_number: dto.account_number,
        bank_address: dto.bank_address || null,
        ifsc_code: dto.ifsc_code || null,
        swift_code: dto.swift_code || null,
        iban_code: dto.iban_code || null,
        account_holder_name: dto.account_holder_name,
        email: dto.email || null,
        contact: dto.contact || null,
        bank_currency: bankCurrency,
        company_key: dto.company_key,
        module_key: moduleKey,
        module_name: moduleName,
        ledger_account_id: ledger_account_id || null,
      };

      logger.log(`✅ Bank account created successfully: ${JSON.stringify(response)}`);
      return response;
    } catch (err) {
      try {
        await inventoryRunner.rollbackTransaction();
      } catch (e) {}
      try {
        await accountsRunner.rollbackTransaction();
      } catch (e) {}

      logger.error('Failed to create company bank details', err);
      if (err instanceof BadRequestException || err instanceof InternalServerErrorException) throw err;
      throw new InternalServerErrorException('Internal server error while creating bank account');
    } finally {
      try {
        await inventoryRunner.release();
      } catch (e) {}
      try {
        await accountsRunner.release();
      } catch (e) {}
    }
  }

  async findOne(id: number) {
    const bank = await this.repo.findOne(id);
    if (!bank) throw new NotFoundException('Company bank not found');
    return bank;
  }

  /**
   * NOTE: `bank_key` (which bank_master this account belongs to) is intentionally
   * NEVER updated here. Once a company bank account is created it stays tied to
   * the bank it was created against — the UI enforces this by disabling the
   * "Bank" selector while editing, and this method simply ignores dto.bank_key.
   */
  async update(id: number, dto: any) {
    const bankCurrency = dto.bank_currency != null
      ? await this.resolveBankCurrency(dto.bank_currency)
      : undefined;
    const inventoryRunner = this.inventoryDataSource.createQueryRunner();
    const accountsRunner = this.accountsDataSource.createQueryRunner();

    try {
      await inventoryRunner.connect();
      await accountsRunner.connect();
      await inventoryRunner.startTransaction();
      await accountsRunner.startTransaction();

      const bankRows: any[] = await inventoryRunner.query(
        `SELECT bank_details_key, bank_key
         FROM ${this.inventoryDbName}.bank_details
         WHERE bank_details_key = ?
         LIMIT 1`,
        [id],
      );

      const bankRow = bankRows.length > 0 ? bankRows[0] : null;
      if (!bankRow) {
        throw new NotFoundException(`Bank with ID ${id} not found`);
      }

      await inventoryRunner.query(
        `UPDATE ${this.inventoryDbName}.bank_details
         SET bank_branch_name = COALESCE(?, bank_branch_name),
             bank_address = COALESCE(?, bank_address),
             account_number = COALESCE(?, account_number),
             ifsc_code = COALESCE(?, ifsc_code),
             swift_code = COALESCE(?, swift_code),
             iban_code = COALESCE(?, iban_code),
             account_holder_name = COALESCE(?, account_holder_name),
             email = COALESCE(?, email),
             contact = COALESCE(?, contact),
             bank_currency = COALESCE(?, bank_currency),
             is_primary = COALESCE(?, is_primary),
             active_status = COALESCE(?, active_status),
             is_verified_and_approved = COALESCE(?, is_verified_and_approved),
             include_in_invoice = COALESCE(?, include_in_invoice)
         WHERE bank_details_key = ?`,
        [
          dto.bank_branch_name ?? null,
          dto.bank_address ?? null,
          dto.account_number ?? null,
          dto.ifsc_code ?? null,
          dto.swift_code ?? null,
          dto.iban_code ?? null,
          dto.account_holder_name ?? null,
          dto.email ?? null,
          dto.contact ?? null,
          bankCurrency ?? null,
          dto.is_primary != null ? (dto.is_primary ? 1 : 0) : null,
          dto.active_status != null ? (dto.active_status ? 1 : 0) : null,
          dto.is_verified_and_approved != null ? (dto.is_verified_and_approved ? 1 : 0) : null,
          dto.include_in_invoice != null ? (dto.include_in_invoice ? 1 : 0) : null,
          bankRow.bank_details_key,
        ],
      );

      const actualBankId = Number(bankRow.bank_details_key);

      // ── Ledger: assign existing OR create new — same flexibility as create() ──
      const ledger_account_id = await this.resolveOrCreateLedgerAccountId(
        actualBankId,
        dto.ledger_account_id,
        dto.new_ledger,
      );

      if (ledger_account_id) {
        await this.upsertLedgerMapping(accountsRunner, actualBankId, ledger_account_id);
      }

      // ── Slip templates: replace assignment set only if the caller sent one ──
      await this.replaceSlipTemplateAssignments(accountsRunner, actualBankId, dto.slip_template_ids);

      await inventoryRunner.commitTransaction();
      await accountsRunner.commitTransaction();

      return {
        bank_details_key: Number(bankRow.bank_details_key),
        bank_key: Number(bankRow.bank_key),
        bank_id: actualBankId,
        bank_branch_name: dto.bank_branch_name,
        account_number: dto.account_number,
        bank_address: dto.bank_address || null,
        ifsc_code: dto.ifsc_code || null,
        swift_code: dto.swift_code || null,
        iban_code: dto.iban_code || null,
        account_holder_name: dto.account_holder_name,
        email: dto.email ?? null,
        contact: dto.contact ?? null,
        bank_currency: bankCurrency || null,
        ledger_account_id: ledger_account_id || null,
      };
    } catch (err) {
      try {
        await inventoryRunner.rollbackTransaction();
      } catch (e) {}
      try {
        await accountsRunner.rollbackTransaction();
      } catch (e) {}

      this.logger.error('Failed to update bank', err);
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException('Internal server error while updating bank account');
    } finally {
      try {
        await inventoryRunner.release();
      } catch (e) {}
      try {
        await accountsRunner.release();
      } catch (e) {}
    }
  }

  async toggleStatus(id: number, dto: any) {
    const status = String(dto?.status || '').toLowerCase();
    if (!['active', 'inactive'].includes(status)) {
      throw new BadRequestException("Status must be 'active' or 'inactive'");
    }

    const rows: any[] = await this.inventoryDataSource.manager.query(
      `SELECT bank_details_key, bank_key
       FROM ${this.inventoryDbName}.bank_details
       WHERE bank_details_key = ?
       LIMIT 1`,
      [id],
    );

    if (rows.length === 0) {
      throw new NotFoundException(`Bank with ID ${id} not found`);
    }

    const activeBit = status === 'active' ? 1 : 0;
    await this.inventoryDataSource.manager.query(
      `UPDATE ${this.inventoryDbName}.bank_details SET active_status = ? WHERE bank_details_key = ?`,
      [activeBit, rows[0].bank_details_key],
    );

    this.logger.log(`Bank ${id} status changed to: ${status}`);

    return {
      bank_id: id,
      status,
      message: `Bank status updated to ${status}`,
    };
  }

  async remove(id: number) {
    const inventoryRunner = this.inventoryDataSource.createQueryRunner();
    const accountsRunner = this.accountsDataSource.createQueryRunner();

    try {
      await inventoryRunner.connect();
      await accountsRunner.connect();
      await inventoryRunner.startTransaction();
      await accountsRunner.startTransaction();

      const rows: any[] = await inventoryRunner.query(
        `SELECT bank_details_key, bank_key, account_number
         FROM ${this.inventoryDbName}.bank_details
         WHERE bank_details_key = ?
         LIMIT 1`,
        [id],
      );

      const bankRow = rows.length > 0 ? rows[0] : null;
      if (!bankRow) {
        throw new NotFoundException(`Bank with ID ${id} not found`);
      }

      const actualBankId = Number(bankRow.bank_details_key);

      await accountsRunner.query('DELETE FROM bank_ledger_mapping WHERE bank_id = ?', [actualBankId]);
      await accountsRunner.query('DELETE FROM bank_slip_template_assignments WHERE bank_id = ?', [actualBankId]);
      await inventoryRunner.query(
        `DELETE FROM ${this.inventoryDbName}.bank_details WHERE bank_details_key = ?`,
        [bankRow.bank_details_key],
      );

      await accountsRunner.commitTransaction();
      await inventoryRunner.commitTransaction();

      this.logger.log(
        `✅ Bank account '${bankRow.account_number}' (ID: ${id}) deleted successfully`,
      );
      return {
        message: `Bank account deleted successfully`,
      };
    } catch (err) {
      try {
        await inventoryRunner.rollbackTransaction();
      } catch (e) {}
      try {
        await accountsRunner.rollbackTransaction();
      } catch (e) {}

      this.logger.error('Failed to delete bank', err);
      if (err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Internal server error while deleting bank account');
    } finally {
      try {
        await inventoryRunner.release();
      } catch (e) {}
      try {
        await accountsRunner.release();
      } catch (e) {}
    }
  }

  async autoCreateLedger(bankId: number) {
    const bankRows: any[] = await this.inventoryDataSource.manager.query(
      `SELECT bank_details_key, bank_key, account_number, bank_currency
      FROM ${this.inventoryDbName}.bank_details
      WHERE bank_details_key = ?
      LIMIT 1`,
      [bankId],
    );
    const bankRow = bankRows.length > 0 ? bankRows[0] : null;
    if (!bankRow) {
      throw new NotFoundException(`Bank with ID ${bankId} not found`);
    }
    const actualBankId = Number(bankRow.bank_details_key);

    const existingMapping = await this.bankLedgerRepo.findByBankId(actualBankId);
    if (existingMapping) {
      return {
        created: false,
        message: 'Ledger already exists for this bank',
        ledger_account_id: (existingMapping as any).ledgerAccountId,
        ledger_code: (existingMapping as any).ledgerAccount?.code ?? null,
        ledger_name: (existingMapping as any).ledgerAccount?.name ?? null,
      };
    }

    const nameRows: any[] = await this.usersDataSource.manager.query(
      `SELECT bank_name FROM ${this.userDbName}.bank_master
      WHERE bank_key = ? AND (delete_flag = 0 OR delete_flag IS NULL)
      LIMIT 1`,
      [Number(bankRow.bank_key)],
    );
    const bankName = nameRows.length > 0 ? nameRows[0].bank_name : `Bank ${actualBankId}`;

    const parentId = 5; // 1120 Bank Accounts
    const parentAccount = await this.coaRepo.findOne(parentId);
    if (!parentAccount) {
      throw new BadRequestException(
        `Parent account ID ${parentId} not found. Please ensure '1120 Bank Accounts' exists.`,
      );
    }

    const code = `BANK-${actualBankId}-${Date.now()}`;
    const name = `${bankName}${bankRow.account_number ? ' - ' + bankRow.account_number : ''}`;

    const newAccount = await this.coaService.create({
      code,
      name,
      description: `Auto-created ledger for ${bankName}`,
      account_type: parentAccount.account_type,
      normal_balance: (parentAccount as any).normal_balance ?? null,
      is_group: false,
      parent_id: parentId,
      currency: bankRow.bank_currency || null,
      allow_posting: true,
    } as any);

    // When approval is required, create() returns a request rather than a
    // ChartOfAccount. Do not create a bank-ledger mapping until it is approved.
    if (!('id' in newAccount)) {
      if (newAccount.pending_approval) {
        return {
          created: false,
          pending_approval: true,
          request_id: newAccount.request_id,
          message: newAccount.message,
          ledger_code: code,
          ledger_name: name,
        };
      }
      throw new InternalServerErrorException(
        'COA creation did not return a ledger account.',
      );
    }

    const mapping = await this.bankLedgerRepo.create({
      bankId: actualBankId,
      ledgerAccountId: newAccount.id,
      isDefault: true,
    } as any);

    this.logger.log(
      `Auto-created ledger for bank_id=${actualBankId}: ledger_account_id=${newAccount.id}`,
    );

    return {
      created: true,
      message: 'Ledger account created and mapped',
      ledger_account_id: newAccount.id,
      ledger_code: code,
      ledger_name: name,
      mapping_id: (mapping as any).id,
    };
  }
}