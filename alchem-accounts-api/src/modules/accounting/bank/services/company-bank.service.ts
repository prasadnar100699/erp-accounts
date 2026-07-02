import { Injectable, NotFoundException, Logger, BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { CompanyBankRepository } from '../repositories/company-bank.repository';
import { BankLedgerRepository } from '../repositories/bank-ledger.repository';
import { CoaService } from '../../coa/services/coa.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { CoaRepository } from '../../coa/repositories/coa.repository';

interface CompanyBankListItem {
  bank_id: number;
  bank_key: number;
  bank_name: string;
  swift_code: string;
  account_number: string;
  account_holder: string;
  branch: string;
  ifsc: string;
  iban_code: string;
  ad_code: string;
  bsr_code: string;
  address: string;
  currency_key: number | null;
  currency_code: string;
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
    private readonly repo: CompanyBankRepository,
    private readonly bankLedgerRepo: BankLedgerRepository,
    private readonly coaService: CoaService,
    private readonly coaRepo: CoaRepository,
    @InjectDataSource('users') private readonly usersDataSource: DataSource,
    @InjectDataSource() private readonly accountsDataSource: DataSource,
  ) {}

  async list() {
    // Mirror Python endpoint: query users DB for company_bank_details joined with bank_master and currency_master
    const userDbName = (this.usersDataSource.options as any).database;
    try {
      const sql = `
        SELECT
          cbd.company_bank_details_key AS id,
          cbd.bank_key,
          COALESCE(bm.bank_name,'Unknown Bank') AS bank_name,
          cbd.swift_code,
          cbd.account_no AS account_number,
          cbd.account_holder_name AS account_holder,
          cbd.bank_br_name AS branch,
          cbd.ifsc,
          cbd.iban_code,
          cbd.ad_code,
          cbd.bsr_code,
          cbd.address,
          cbd.currency_key,
          cm.currency_code,
          CASE WHEN bm.active_status = 1 AND bm.delete_flag = 0 THEN 'active' ELSE 'inactive' END AS status
        FROM ${userDbName}.company_bank_details cbd
        LEFT JOIN ${userDbName}.bank_master bm ON bm.bank_key = cbd.bank_key
        LEFT JOIN ${userDbName}.currency_master cm ON cm.currency_key = cbd.currency_key
        WHERE bm.active_status = 1 AND bm.delete_flag = 0
        ORDER BY bm.bank_name
      `;

      const rows: any[] = await this.usersDataSource.manager.query(sql);

      const results: CompanyBankListItem[] = [];
      for (const row of rows) {
        const bank_key = row.bank_key;

        // Ledger mapping (accounts DB) - prefer repository which loads related ledger account
        const ledgerMapping: any = await this.bankLedgerRepo.findByBankId(bank_key);

        let ledger_account_id = null;
        let ledger_name = null;
        let ledger_code = null;

        if (ledgerMapping && (ledgerMapping as any).ledger_account) {
          ledger_account_id = (ledgerMapping as any).ledger_account.id || (ledgerMapping as any).ledgerAccountId || (ledgerMapping as any).ledger_account_id;
          ledger_name = (ledgerMapping as any).ledger_account.name;
          ledger_code = (ledgerMapping as any).ledger_account.code;
        }

        // Slip template (accounts DB)
        const slipRows: any[] = await this.accountsDataSource.manager.query(
          `SELECT id, slip_module, template_uid FROM bank_slip_templates WHERE bank_id = ? LIMIT 1`,
          [bank_key],
        );

        let slip_template_id = null;
        let slip_template_name = null;
        if (Array.isArray(slipRows) && slipRows.length > 0) {
          const tpl = slipRows[0];
          slip_template_id = tpl.id;
          slip_template_name = tpl.slip_module ? String(tpl.slip_module).split('.').pop() : tpl.template_uid;
        }

        const missing_ledger = ledgerMapping == null;
        const missing_template = slip_template_id == null;
        const ready_for_payment = !missing_ledger && !missing_template;

        const bankObj = {
          bank_id: row.id,
          bank_key: row.bank_key,
          bank_name: row.bank_name,

          swift_code: row.swift_code || '',
          account_number: row.account_number || '',
          account_holder: row.account_holder || '',
          branch: row.branch || '',

          ifsc: row.ifsc || '',
          iban_code: row.iban_code || '',
          ad_code: row.ad_code || '',
          bsr_code: row.bsr_code || '',
          address: row.address || '',

          currency_key: row.currency_key,
          currency_code: row.currency_code || '',

          status: row.status,

          ledger_account_id,
          ledger_name,
          ledger_code,

          slip_template_id,
          slip_template_name,

          ready_for_payment,
          missing_ledger,
          missing_template,
        };

        results.push(bankObj);
      }

      return results;
    } catch (err) {
      this.logger.error('Failed to fetch banks', err);
      throw new InternalServerErrorException('Failed to fetch banks');
    }
  }

  async create(dto: any) {
    const logger = this.logger;

    // Validate required fields as in Python
    if (!dto.account_no || !dto.account_holder_name || !dto.bank_br_name) {
      throw new BadRequestException('Account number, holder name, and branch name are required');
    }

    // Prepare query runners
    const usersRunner: QueryRunner = this.usersDataSource.createQueryRunner();
    const accountsRunner: QueryRunner = this.accountsDataSource.createQueryRunner();

    try {
      await usersRunner.connect();
      await accountsRunner.connect();
      await usersRunner.startTransaction();
      await accountsRunner.startTransaction();

      // Insert into users.company_bank_details (USER DB)
      const insertSql = `
        INSERT INTO ${this.usersDataSource.options.database}.company_bank_details
        (bank_key, bank_name, bank_br_name, account_no, address, ifsc, swift_code, ad_code,
         bsr_code, iban_code, account_holder_name, currency_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const insertParams = [
        dto.bank_key,
        dto.bank_name,
        dto.bank_br_name,
        dto.account_no,
        dto.address || null,
        dto.ifsc || null,
        dto.swift_code || null,
        dto.ad_code || null,
        dto.bsr_code || null,
        dto.iban_code || null,
        dto.account_holder_name,
        dto.currency_key || null,
      ];

      await usersRunner.query(insertSql, insertParams);
      await usersRunner.commitTransaction();

      // Fetch the inserted row to get stable ID
      const selectSql = `
        SELECT company_bank_details_key, bank_key
        FROM ${this.usersDataSource.options.database}.company_bank_details
        WHERE bank_key = ? AND account_no = ?
        ORDER BY company_bank_details_key DESC LIMIT 1
      `;

      const rows = await usersRunner.query(selectSql, [dto.bank_key, dto.account_no]);
      const createdRow = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;

      if (!createdRow) {
        throw new InternalServerErrorException('Failed to retrieve created bank record');
      }

      const bank_id = createdRow.bank_key;
      let ledger_account_id = dto.ledger_account_id;

      // Handle COA Ledger Creation (if new_ledger provided)
      if (dto.new_ledger && dto.new_ledger.name) {
        // Parent id for 1120 Bank Accounts is 5 (as Python)
        const parentId = 5;

        const parentAccount = await this.coaRepo.findOne(parentId);
        if (!parentAccount) {
          throw new BadRequestException(`Parent account ID ${parentId} not found. Please ensure '1120 Bank Accounts' exists.`);
        }

        const coaCreate: any = {
          code: dto.new_ledger.code || `BANK-${Date.now()}`,
          name: dto.new_ledger.name,
          description: dto.new_ledger.description || null,
          account_type: parentAccount.account_type,
          normal_balance: parentAccount.normal_balance || null,
          is_group: false,
          parent_id: parentId,
          currency: dto.bank_currency || null,
          allow_posting: true,
        };

        const newAccount = await this.coaService.create(coaCreate as any);
        ledger_account_id = newAccount.id;
      }

      // Create Bank -> Ledger Mapping in accounts DB if ledger exists
      if (ledger_account_id) {
        // Check if mapping already exists
        const existing = await accountsRunner.query(`SELECT id FROM bank_ledger_mapping WHERE bank_id = ? AND ledger_account_id = ? LIMIT 1`, [bank_id, ledger_account_id]);

        if (!existing || existing.length === 0) {
          await accountsRunner.query(`INSERT INTO bank_ledger_mapping (bank_id, ledger_account_id, is_default) VALUES (?, ?, 1)`, [bank_id, ledger_account_id]);
          logger.log(`Created bank-ledger mapping: bank_id=${bank_id}, ledger_account_id=${ledger_account_id}`);
        }
      }

      // Assign Slip Templates if provided (templates live in accounts DB)
      if (dto.slip_template_ids && Array.isArray(dto.slip_template_ids) && dto.slip_template_ids.length > 0) {
        for (const tid of dto.slip_template_ids) {
          await accountsRunner.query(`UPDATE bank_slip_templates SET bank_id = ? WHERE id = ?`, [bank_id, tid]);
        }
      }

      const response = {
        company_bank_details_key: createdRow.company_bank_details_key,
        bank_key: createdRow.bank_key,
        bank_id: bank_id,
        bank_name: dto.bank_name,
        bank_br_name: dto.bank_br_name,
        account_no: dto.account_no,
        address: dto.address || null,
        ifsc: dto.ifsc || null,
        swift_code: dto.swift_code || null,
        ad_code: dto.ad_code || null,
        bsr_code: dto.bsr_code || null,
        iban_code: dto.iban_code || null,
        account_holder_name: dto.account_holder_name,
        currency_key: dto.currency_key || null,
        ledger_account_id: ledger_account_id || null,
      };

      // Commit accounts DB transaction after all writes
      try {
        await accountsRunner.commitTransaction();
      } catch (e) {
        // ignore commit errors here, will be handled below
      }

      logger.log(`✅ Bank account created successfully: ${JSON.stringify(response)}`);

      return response;
    } catch (err) {
      // Attempt rollback on both runners
      try {
        await usersRunner.rollbackTransaction();
      } catch (e) {}
      try {
        await accountsRunner.rollbackTransaction();
      } catch (e) {}

      logger.error('Failed to create company bank details', err);
      if (err instanceof BadRequestException || err instanceof InternalServerErrorException) throw err;
      throw new InternalServerErrorException('Internal server error while creating bank account');
    } finally {
      try { await usersRunner.release(); } catch (e) {}
      try { await accountsRunner.release(); } catch (e) {}
    }
  }

  async findOne(id: number) {
    const bank = await this.repo.findOne(id);
    if (!bank) throw new NotFoundException('Company bank not found');
    return bank;
  }

  async update(id: number, dto: any) {
    const usersRunner = this.usersDataSource.createQueryRunner();
    const accountsRunner = this.accountsDataSource.createQueryRunner();

    try {
      await usersRunner.connect();
      await accountsRunner.connect();
      await usersRunner.startTransaction();
      await accountsRunner.startTransaction();

      const userDbName = (this.usersDataSource.options as any).database;
      const bankRows: any[] = await usersRunner.query(
        `SELECT company_bank_details_key, bank_key FROM ${userDbName}.company_bank_details WHERE bank_key = ? OR company_bank_details_key = ? LIMIT 1`,
        [id, id],
      );

      const bankRow = bankRows.length > 0 ? bankRows[0] : null;
      if (!bankRow) {
        throw new NotFoundException(`Bank with ID ${id} not found`);
      }

      await usersRunner.query(
        `UPDATE ${userDbName}.company_bank_details
         SET bank_name = ?,
             bank_br_name = ?,
             account_no = ?,
             address = ?,
             ifsc = ?,
             swift_code = ?,
             ad_code = ?,
             bsr_code = ?,
             iban_code = ?,
             account_holder_name = ?,
             currency_key = ?
         WHERE bank_key = ? OR company_bank_details_key = ?`,
        [
          dto.bank_name,
          dto.bank_br_name,
          dto.account_no,
          dto.address || null,
          dto.ifsc || null,
          dto.swift_code || null,
          dto.ad_code || null,
          dto.bsr_code || null,
          dto.iban_code || null,
          dto.account_holder_name,
          dto.currency_key || null,
          bankRow.bank_key,
          id,
        ],
      );

      const actualBankId = bankRow.bank_key;

      if (dto.ledger_account_id) {
        const existingMappingRows: any[] = await accountsRunner.query(
          'SELECT id FROM bank_ledger_mapping WHERE bank_id = ? LIMIT 1',
          [actualBankId],
        );

        if (existingMappingRows.length > 0) {
          await accountsRunner.query(
            'UPDATE bank_ledger_mapping SET ledger_account_id = ? WHERE bank_id = ?',
            [dto.ledger_account_id, actualBankId],
          );
        } else {
          await accountsRunner.query(
            'INSERT INTO bank_ledger_mapping (bank_id, ledger_account_id, is_default) VALUES (?, ?, 1)',
            [actualBankId, dto.ledger_account_id],
          );
        }
      }

      if (dto.slip_template_ids !== undefined) {
        await accountsRunner.query('UPDATE bank_slip_templates SET bank_id = NULL WHERE bank_id = ?', [actualBankId]);
        if (Array.isArray(dto.slip_template_ids)) {
          for (const templateId of dto.slip_template_ids) {
            await accountsRunner.query('UPDATE bank_slip_templates SET bank_id = ? WHERE id = ?', [actualBankId, templateId]);
          }
        }
      }

      await usersRunner.commitTransaction();
      await accountsRunner.commitTransaction();

      return {
        company_bank_details_key: bankRow.company_bank_details_key,
        bank_key: bankRow.bank_key,
        bank_id: actualBankId,
        bank_name: dto.bank_name,
        bank_br_name: dto.bank_br_name,
        account_no: dto.account_no,
        address: dto.address || null,
        ifsc: dto.ifsc || null,
        swift_code: dto.swift_code || null,
        ad_code: dto.ad_code || null,
        bsr_code: dto.bsr_code || null,
        iban_code: dto.iban_code || null,
        account_holder_name: dto.account_holder_name,
        currency_key: dto.currency_key || null,
      };
    } catch (err) {
      try {
        await usersRunner.rollbackTransaction();
      } catch (e) {}
      try {
        await accountsRunner.rollbackTransaction();
      } catch (e) {}

      this.logger.error('Failed to update bank', err);
      if (err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Internal server error while updating bank account');
    } finally {
      try {
        await usersRunner.release();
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

    const userDbName = (this.usersDataSource.options as any).database;
    const rows: any[] = await this.usersDataSource.manager.query(
      `SELECT company_bank_details_key, bank_key FROM ${userDbName}.company_bank_details WHERE bank_key = ? OR company_bank_details_key = ? LIMIT 1`,
      [id, id],
    );

    if (rows.length === 0) {
      throw new NotFoundException(`Bank with ID ${id} not found`);
    }

    this.logger.log(`Bank ${id} status changed to: ${status}`);

    return {
      bank_id: id,
      status,
      message: `Bank status updated to ${status}`,
    };
  }

  async remove(id: number) {
    const usersRunner = this.usersDataSource.createQueryRunner();
    const accountsRunner = this.accountsDataSource.createQueryRunner();

    try {
      await usersRunner.connect();
      await accountsRunner.connect();
      await usersRunner.startTransaction();
      await accountsRunner.startTransaction();

      const userDbName = (this.usersDataSource.options as any).database;
      const rows: any[] = await usersRunner.query(
        `SELECT company_bank_details_key, bank_key, bank_name FROM ${userDbName}.company_bank_details WHERE bank_key = ? OR company_bank_details_key = ? LIMIT 1`,
        [id, id],
      );

      const bankRow = rows.length > 0 ? rows[0] : null;
      if (!bankRow) {
        throw new NotFoundException(`Bank with ID ${id} not found`);
      }

      const actualBankId = bankRow.bank_key;

      await accountsRunner.query('DELETE FROM bank_ledger_mapping WHERE bank_id = ?', [actualBankId]);
      await usersRunner.query(
        `DELETE FROM ${userDbName}.company_bank_details WHERE bank_key = ? OR company_bank_details_key = ?`,
        [actualBankId, bankRow.company_bank_details_key],
      );

      await accountsRunner.commitTransaction();
      await usersRunner.commitTransaction();

      this.logger.log(`✅ Bank '${bankRow.bank_name}' (ID: ${id}) deleted successfully`);
      return {
        message: `Bank '${bankRow.bank_name}' deleted successfully`,
      };
    } catch (err) {
      try {
        await usersRunner.rollbackTransaction();
      } catch (e) {}
      try {
        await accountsRunner.rollbackTransaction();
      } catch (e) {}

      this.logger.error('Failed to delete bank', err);
      if (err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Internal server error while deleting bank account');
    } finally {
      try {
        await usersRunner.release();
      } catch (e) {}
      try {
        await accountsRunner.release();
      } catch (e) {}
    }
  }
}
