// src/modules/accounting/coa-import/services/coa-party-import.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryRunner, Repository } from 'typeorm';
import * as XLSX from 'xlsx';

import { ChartOfAccount } from '../../entities/coa.entity';
import { SupplierCoaMapping } from '../../entities/supplier-coa-mapping.entity';
import { ApSupplierAccount } from '../../entities/ap-supplier-account.entity';
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';
import { SupplierMaster } from '../../integration/entities/supplier-master.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { CoaAuditService } from '../../coa/audit/coa-audit.service';
import { AuditActor } from '../../coa/audit/coa-audit.types';
import { COA_CURRENCY } from '../../coa/constants/coa.constants';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';
import { CoaImportPreviewDto, CoaImportRowDto } from '../dto/coa-import-preview.dto';
import {
  PARTY_CONFIG,
  PARTY_TEMPLATE_HEADERS,
  PartyType,
} from '../config/party-ledger.config';

export interface PartyImportRow extends CoaImportRowDto {
  partyKey?: number;
  openingDebit: number;
  openingCredit: number;
}

interface LinkStats {
  linked: number;
  skipped: number;
}

interface PostBatchResult {
  created: number;
  updated: number;
  accountIds: number[];
  codeToId: Map<string, number>;
}

const chunk = <T,>(arr: T[], size = 500): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

/**
 * Parses party Excel, validates rows, creates/updates COA + mappings.
 * Opening balances are posted by CoaPartyOpeningService (session confirm),
 * not by this service's legacy confirm path unless explicitly requested.
 *
 * Currency resolution for every ledger:
 *   row currency  →  options.defaultCurrency  →  company profile default currency
 */
@Injectable()
export class CoaPartyImportService {
  private readonly logger = new Logger(CoaPartyImportService.name);

  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    @InjectDataSource() private readonly defaultDs: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    private readonly audit: CoaAuditService,
  ) {}

  /**
   * Resolve the fallback currency once per operation (not per row).
   * Called with no company key on purpose: company_key may be a non-numeric
   * string and CompanyService.getCompanyProfile runs Number() on it.
   */
  private async resolveFallbackCurrency(
    options: ImportCoaOptionsDto,
  ): Promise<string> {
    void options;
    return COA_CURRENCY; // every account is BIF
  }

  private async generateUniqueAutoCode(
    type: PartyType,
    partyKey: number,
    reservedCodes: Set<string>,
  ): Promise<string> {
    const cfg = PARTY_CONFIG[type];

    // A marks an automatically generated account code.
    const base =
      `${cfg.parentFallbackCode}-A-${String(partyKey).padStart(4, '0')}`;

    let candidate = base;
    let suffix = 2;

    while (true) {
      const normalized = candidate.toUpperCase();

      const existsInSheet = reservedCodes.has(normalized);

      const existsInCoa = await this.coaRepo.findOne({
        where: { code: normalized } as any,
      });

      if (!existsInSheet && !existsInCoa) {
        return normalized;
      }

      candidate = `${base}-${suffix++}`;
    }
  }

  /* ───────────── parse ───────────── */

  parsePartyFile(type: PartyType, buffer: Buffer): PartyImportRow[] {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
    const sheetName =
      wb.SheetNames.find((n) => /chart|account|ledger|coa/i.test(n)) ||
      wb.SheetNames[0];
    if (!sheetName) {
      throw new BadRequestException('Workbook has no sheets.');
    }
    const sheet = wb.Sheets[sheetName];
    const aoa: unknown[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: '',
      raw: false,
    });

    if (!aoa.length) {
      throw new BadRequestException('The sheet is empty.');
    }

    const header = (aoa[0] || []).map((h) =>
      String(h || '')
        .trim()
        .toLowerCase(),
    );

    const idx = {
      code: header.findIndex(
        (h) => h.includes('account code') || h === 'code',
      ),
      name: header.findIndex(
        (h) =>
          h.includes('account name') ||
          h.includes('client name') ||
          h === 'name',
      ),
      currency: header.findIndex((h) => h.includes('currency')),
      openingDebit: header.findIndex(
        (h) => h.includes('opening debit') || h === 'debit',
      ),
      openingCredit: header.findIndex(
        (h) => h.includes('opening credit') || h === 'credit',
      ),
      description: header.findIndex((h) => h.includes('description')),
      isActive: header.findIndex((h) => h.includes('active')),
      partyKey: header.findIndex(
        (h) => h.includes('party key') || h === 'partykey' || h === 'key',
      ),
    };

    if (idx.name < 0 || (idx.code < 0 && type !== 'CLIENT')) {
      throw new BadRequestException(
        `Missing required columns. Expected a client/account name and the required party details. Account Code is optional for client imports.`,
      );
    }
    if (idx.partyKey < 0) {
      throw new BadRequestException(
        'Party Key column is required (use the downloaded template).',
      );
    }

    const rows: PartyImportRow[] = [];
    for (let i = 1; i < aoa.length; i++) {
      const r = aoa[i] || [];
      const accountCode =
        idx.code >= 0 ? this.cellText(r[idx.code]) : '';
      const accountName = this.cellText(r[idx.name]);
      const partyKeyRaw = idx.partyKey >= 0 ? r[idx.partyKey] : null;

      // Skip completely empty rows
      if (!accountCode && !accountName && (partyKeyRaw == null || partyKeyRaw === '')) {
        continue;
      }

      const partyKeyNum = Number(String(partyKeyRaw ?? '').replace(/,/g, '').trim());
      const partyKey = Number.isFinite(partyKeyNum) && partyKeyNum > 0 ? partyKeyNum : undefined;

      const openingDebit =
        idx.openingDebit >= 0
          ? this.cellAmount(r[idx.openingDebit])
          : 0;

      const openingCredit =
        idx.openingCredit >= 0
          ? this.cellAmount(r[idx.openingCredit])
          : 0;

      // Apply this filtering only to CLIENT imports.
      // Supplier import behaviour remains unchanged.
      if (type === 'CLIENT') {
        const hasClientName = Boolean(accountName.trim());
        const hasPartyKey = Boolean(partyKey);
        const hasOpeningBalance =
          openingDebit > 0 || openingCredit > 0;

        if (!hasClientName || !hasPartyKey || !hasOpeningBalance) {
          continue;
        }
      }

      rows.push({
        rowNumber: i + 1,
        accountCode,
        accountName,
        isGroup: false,
        allowPosting: true,
        isActive: this.cellBool(
          idx.isActive >= 0 ? r[idx.isActive] : 'YES',
          true,
        ),
        currency:
          idx.currency >= 0
            ? this.cellText(r[idx.currency]).toUpperCase() || undefined
            : undefined,
        description:
          idx.description >= 0
            ? this.cellText(r[idx.description])
            : undefined,
        openingDebit,
        openingCredit,
        partyKey,
        status: 'VALID',
        errors: [],
      });
    }

    return rows;
  }

  /* ───────────── validate (no writes) ───────────── */

  async validate(
    type: PartyType,
    buffer: Buffer,
    options: ImportCoaOptionsDto,
  ) {
    const cfg = PARTY_CONFIG[type];
    const rows = this.parsePartyFile(type, buffer);
    if (rows.length === 0) {
      throw new BadRequestException('The sheet has no data rows.');
    }

    const fallbackCurrency = await this.resolveFallbackCurrency(options);

    const keys = [
      ...new Set(
        rows.map((r) => r.partyKey).filter((k): k is number => !!k),
      ),
    ];
    const master = await this.loadMasterKeys(type, keys);

    const seenCodes = new Set<string>();
    const seenKeys = new Set<number>();
    const results: PartyImportRow[] = [];

    for (const row of rows) {
      const errors: string[] = [];
      let codeKey = (row.accountCode || '').trim().toUpperCase();

      // Auto-generate only for CLIENT imports.
      // Require client name, Party Key and a non-zero opening balance.
      if (
        type === 'CLIENT' &&
        !codeKey &&
        row.accountName?.trim() &&
        row.partyKey &&
        (row.openingDebit > 0 || row.openingCredit > 0)
      ) {
        codeKey = await this.generateUniqueAutoCode(
          type,
          row.partyKey,
          seenCodes,
        );

        row.accountCode = codeKey;
      }

      if (!codeKey) {
        errors.push(
          'Account Code is required or could not be generated.',
        );
      }
      if (!row.accountName?.trim()) {
        errors.push('Account Name is required.');
      }
      if (row.currency && row.currency.trim().toUpperCase() !== COA_CURRENCY) {
        errors.push(`Currency must be ${COA_CURRENCY} (got ${row.currency}).`);
      }
      if (codeKey && seenCodes.has(codeKey)) {
        errors.push('Duplicate Account Code in this sheet.');
      }
      if (codeKey) {
        seenCodes.add(codeKey);
      }

      if (!row.partyKey) {
        errors.push('Party Key is required (use the downloaded template).');
      } else {
        if (!master.has(row.partyKey)) {
          errors.push(
            `${cfg.label} ${row.partyKey} was not found (or is inactive) in the master.`,
          );
        }
        if (seenKeys.has(row.partyKey)) {
          errors.push(`Duplicate Party Key ${row.partyKey} in this sheet.`);
        }
        seenKeys.add(row.partyKey);
      }

      if (row.openingDebit < 0) errors.push('Opening Debit cannot be negative.');
      if (row.openingCredit < 0) {
        errors.push('Opening Credit cannot be negative.');
      }
      if (row.openingDebit > 0 && row.openingCredit > 0) {
        errors.push(
          'Use either Opening Debit or Opening Credit, not both on the same row.',
        );
      }

      // Existing COA by code (lightweight)
      let alreadyExists = false;
      let existingAccountId: number | undefined;
      if (codeKey) {
        const existing = await this.coaRepo.findOne({
          where: { code: codeKey } as any,
        });
        if (existing) {
          alreadyExists = true;
          existingAccountId = existing.id;
          if (!options.updateExisting) {
            errors.push(
              `Account Code ${codeKey} already exists in COA. Enable "Update existing" or use a new code.`,
            );
          }
        }
      }

      results.push({
        ...row,
        accountCode: codeKey,
        currency: row.currency?.trim().toUpperCase() || fallbackCurrency,
        status: errors.length > 0 ? 'ERROR' : 'VALID',
        errors,
        alreadyExists,
        existingAccountId,
        partyKey: row.partyKey,
        openingDebit: row.openingDebit,
        openingCredit: row.openingCredit,
      });
    }

    const preview = this.recount({
      rows: results,
      totalRows: results.length,
      validRows: 0,
      errorRows: 0,
      groupCount: 0,
      ledgerCount: 0,
      canProceed: false,
    });

    return {
      preview,
      keyByRow: new Map(results.map((r) => [r.rowNumber, r.partyKey!])),
      master,
      partyRows: results,
    };
  }

  /**
   * Re-validate an in-memory row list (after UI edits) without re-parsing Excel.
   */
  async validateRows(
    type: PartyType,
    rows: PartyImportRow[],
    options: ImportCoaOptionsDto,
  ): Promise<PartyImportRow[]> {
    const cfg = PARTY_CONFIG[type];
    const fallbackCurrency = await this.resolveFallbackCurrency(options);
    const keys = [
      ...new Set(
        rows.map((r) => r.partyKey).filter((k): k is number => !!k),
      ),
    ];
    const master = await this.loadMasterKeys(type, keys);
    const seenCodes = new Set<string>();
    const seenKeys = new Set<number>();
    const out: PartyImportRow[] = [];

    for (const row of rows) {
      const errors: string[] = [];
      const od = Number(row.openingDebit || 0);
      const oc = Number(row.openingCredit || 0);

      let codeKey = (row.accountCode || '').trim().toUpperCase();

      if (
        type === 'CLIENT' &&
        !codeKey &&
        row.accountName?.trim() &&
        row.partyKey &&
        (od > 0 || oc > 0)
      ) {
        codeKey = await this.generateUniqueAutoCode(
          type,
          row.partyKey,
          seenCodes,
        );

        row.accountCode = codeKey;
      }

      if (!codeKey) {
        errors.push(
          'Account Code is required or could not be generated.',
        );
      }
      if (!row.accountName?.trim()) errors.push('Account Name is required.');
      if (row.currency && row.currency.trim().toUpperCase() !== COA_CURRENCY) {
        errors.push(`Currency must be ${COA_CURRENCY} (got ${row.currency}).`);
      }
      if (codeKey && seenCodes.has(codeKey)) {
        errors.push('Duplicate Account Code in this session.');
      }
      if (codeKey) {
        seenCodes.add(codeKey);
      }

      if (!row.partyKey) {
        errors.push('Party Key is required.');
      } else {
        if (!master.has(row.partyKey)) {
          errors.push(
            `${cfg.label} ${row.partyKey} was not found (or is inactive) in the master.`,
          );
        }
        if (seenKeys.has(row.partyKey)) {
          errors.push(`Duplicate Party Key ${row.partyKey}.`);
        }
        seenKeys.add(row.partyKey);
      }

      if (od < 0) errors.push('Opening Debit cannot be negative.');
      if (oc < 0) errors.push('Opening Credit cannot be negative.');
      if (od > 0 && oc > 0) {
        errors.push('Use either Opening Debit or Opening Credit, not both.');
      }

      let alreadyExists = false;
      let existingAccountId: number | undefined;
      if (codeKey) {
        const existing = await this.coaRepo.findOne({
          where: { code: codeKey } as any,
        });
        if (existing) {
          alreadyExists = true;
          existingAccountId = existing.id;
          if (!options.updateExisting) {
            errors.push(
              `Account Code ${codeKey} already exists. Enable updateExisting or change the code.`,
            );
          }
        }
      }

      out.push({
        ...row,
        accountCode: codeKey,
        currency: row.currency?.trim().toUpperCase() || fallbackCurrency,
        openingDebit: od,
        openingCredit: oc,
        alreadyExists,
        existingAccountId,
        status: errors.length > 0 ? 'ERROR' : 'VALID',
        errors,
      });
    }

    return out;
  }

  /* ───────────── ledger create under explicit parent ───────────── */

  /**
   * Create/update COA ledgers + party mappings under the chosen parent.
   * Does NOT post opening balances — caller (session) does that once.
   */
  async postLedgersUnderParent(
    type: PartyType,
    validRows: PartyImportRow[],
    parentAccountId: number,
    options: ImportCoaOptionsDto,
    queryRunner: QueryRunner,
    actor?: AuditActor,
  ): Promise<PostBatchResult> {
    const cfg = PARTY_CONFIG[type];
    const coaRepo = queryRunner.manager.getRepository(ChartOfAccount);

    // Resolve once, before the loop. Reads from the users DB, which is a
    // separate connection from the transaction held by queryRunner.
    const fallbackCurrency = await this.resolveFallbackCurrency(options);

    const parent = await coaRepo.findOne({ where: { id: parentAccountId } });
    if (!parent || !parent.is_group) {
      throw new BadRequestException('Parent must be an active group account.');
    }

    let created = 0;
    let updated = 0;
    const accountIds: number[] = [];
    const codeToId = new Map<string, number>();

    for (const row of validRows) {
      const code = row.accountCode.trim().toUpperCase();
      const rowCurrency = row.currency?.trim().toUpperCase() || fallbackCurrency;
      let account: ChartOfAccount | null = await coaRepo.findOne({
        where: { code } as any,
      });

      if (account) {
        const before = { ...account };
        if (!options.updateExisting) {
          throw new BadRequestException(
            `Account ${code} already exists and updateExisting is false.`,
          );
        }
        account.name = row.accountName.trim();
        account.description = row.description || account.description;
        account.currency = rowCurrency;
        account.is_active = row.isActive !== false;
        account.parent_id = parent.id;
        account.account_type = cfg.accountType;
        account.normal_balance = cfg.normalBalance;
        account.allow_posting = true;
        account.is_group = false;
        account = await coaRepo.save(account);
        updated++;
        await this.audit.record(
          {
            account,
            action: 'IMPORT_UPDATE',
            before: before as any,
            after: account as any,
            actor,
            summary: `Updated by ${type.toLowerCase()} ledger import`,
          },
          queryRunner.manager,
        );
      } else {
        const entity = coaRepo.create({
          code,
          name: row.accountName.trim(),
          description: row.description || cfg.description,
          account_type: cfg.accountType,
          normal_balance: cfg.normalBalance,
          allow_posting: true,
          is_group: false,
          is_locked: false,
          system_account: false,
          is_active: row.isActive !== false,
          currency: rowCurrency,
          parent_id: parent.id,
          is_default_control: false,
        } as Partial<ChartOfAccount>);

        account = await coaRepo.save(entity);
        created++;
        await this.audit.record(
          {
            account,
            action: 'IMPORT_CREATE',
            before: null,
            after: account as any,
            actor,
            summary: `Created by ${type.toLowerCase()} ledger import under "${parent.name}"`,
          },
          queryRunner.manager,
        );
      }

      if (!account) {
        throw new BadRequestException(`Failed to save account ${code}`);
      }

      accountIds.push(account.id);
      codeToId.set(code, account.id);
    }

    const keyByRow = new Map(
      validRows.map((r) => [r.rowNumber, r.partyKey!] as const),
    );
    const stats: LinkStats = { linked: 0, skipped: 0 };

    if (type === 'SUPPLIER') {
      await this.linkSuppliers(
        queryRunner,
        validRows,
        keyByRow,
        codeToId,
        options,
        stats,
      );
    } else {
      const keys = validRows
        .map((r) => r.partyKey)
        .filter((k): k is number => !!k);
      const master = await this.loadMasterKeys(type, keys);
      await this.linkClients(
        queryRunner,
        validRows,
        keyByRow,
        codeToId,
        master,
        options,
        stats,
      );
    }

    this.logger.log(
      `postLedgersUnderParent ${type}: created=${created} updated=${updated} linked=${stats.linked}`,
    );

    return { created, updated, accountIds, codeToId };
  }

  /* ───────────── linking (same behaviour as before) ───────────── */

  private async linkSuppliers(
    qr: QueryRunner,
    rows: PartyImportRow[],
    keyByRow: Map<number, number>,
    codeToId: Map<string, number>,
    options: ImportCoaOptionsDto,
    stats: LinkStats,
  ) {
    const mapRepo = qr.manager.getRepository(SupplierCoaMapping);
    const accRepo = qr.manager.getRepository(ApSupplierAccount);

    for (const row of rows) {
      const supplierKey = keyByRow.get(row.rowNumber) ?? row.partyKey;
      const accountId = codeToId.get(row.accountCode.trim().toUpperCase());
      if (!supplierKey || !accountId) continue;

      const mapping = await mapRepo.findOne({ where: { supplierKey } as any });
      if (!mapping) {
        await mapRepo.save(
          mapRepo.create({ supplierKey, coaAccountId: accountId } as any),
        );
        stats.linked++;
      } else if (mapping.coaAccountId !== accountId) {
        if (options.updateExisting) {
          mapping.coaAccountId = accountId;
          await mapRepo.save(mapping);
          stats.linked++;
        } else {
          stats.skipped++;
        }
      }

      const acc = await accRepo.findOne({ where: { supplierKey } as any });
      if (!acc) {
        await accRepo.save(
          accRepo.create({
            supplierKey,
            outstanding_amount: 0,
            advance_amount: 0,
            on_account_amount: 0,
            unallocated_amount: 0,
          } as any),
        );
      }
    }
  }

  private async linkClients(
    qr: QueryRunner,
    rows: PartyImportRow[],
    keyByRow: Map<number, number>,
    codeToId: Map<string, number>,
    master: Map<number, string>,
    options: ImportCoaOptionsDto,
    stats: LinkStats,
  ) {
    const repo = qr.manager.getRepository(ARDebtorAccount);

    for (const row of rows) {
      const clientId = keyByRow.get(row.rowNumber) ?? row.partyKey;
      const accountId = codeToId.get(row.accountCode.trim().toUpperCase());
      if (!clientId || !accountId) continue;

      const existing = await repo.find({
        where: { client_id: clientId } as any,
        order: { id: 'ASC' },
      });

      if (existing.some((d) => d.ledger_account_id === accountId)) continue;

      const unlinked = existing.find((d) => !d.ledger_account_id);
      if (unlinked) {
        unlinked.ledger_account_id = accountId;
        await repo.save(unlinked);
        stats.linked++;
      } else if (existing.length && options.updateExisting) {
        existing[0].ledger_account_id = accountId;
        await repo.save(existing[0]);
        stats.linked++;
      } else if (existing.length) {
        stats.skipped++;
      } else {
        await repo.save(
          repo.create({
            client_id: clientId,
            company_key: master.get(clientId) ?? '0',
            ledger_account_id: accountId,
            status: 'ACTIVE',
            total_debit: 0,
            total_credit: 0,
            outstanding_amount: 0,
            advance_amount: 0,
            on_account_amount: 0,
            unallocated_amount: 0,
          } as any),
        );
        stats.linked++;
      }
    }
  }

  /* ───────────── helpers ───────────── */

  async loadMasterKeys(
    type: PartyType,
    keys: number[],
  ): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    for (const part of chunk(keys)) {
      if (!part.length) continue;
      if (type === 'SUPPLIER') {
        const rows = await this.inventoryDs
          .getRepository(SupplierMaster)
          .createQueryBuilder('s')
          .select('s.supplier_key', 'k')
          .where('s.supplier_key IN (:...part)', { part })
          .andWhere('s.active_status = 1')
          .andWhere('(s.is_delete = 0 OR s.is_delete IS NULL)')
          .getRawMany();
        rows.forEach((r) => out.set(Number(r.k), ''));
      } else {
        const rows = await this.salesDs
          .getRepository(ClientMaster)
          .createQueryBuilder('c')
          .select('c.clientId', 'k')
          .addSelect('c.companyKey', 'ck')
          .where('c.clientId IN (:...part)', { part })
          .andWhere('c.activeStatus = 1')
          .getRawMany();
        rows.forEach((r) => out.set(Number(r.k), String(r.ck ?? '0')));
      }
    }
    return out;
  }

  recount(p: CoaImportPreviewDto): CoaImportPreviewDto {
    const valid = p.rows.filter((r) => r.status === 'VALID');
    p.validRows = valid.length;
    p.errorRows = p.rows.length - valid.length;
    p.groupCount = valid.filter((r) => r.isGroup).length;
    p.ledgerCount = valid.filter((r) => !r.isGroup).length;
    p.canProceed = valid.length === p.rows.length && valid.length > 0;
    return p;
  }

  cellText(v: unknown): string {
    if (v == null) return '';
    return String(v).trim();
  }

  cellBool(v: unknown, defaultVal: boolean): boolean {
    if (v == null || v === '') return defaultVal;
    if (typeof v === 'boolean') return v;
    const s = String(v).trim().toUpperCase();
    if (['YES', 'Y', 'TRUE', '1'].includes(s)) return true;
    if (['NO', 'N', 'FALSE', '0'].includes(s)) return false;
    return defaultVal;
  }

  cellAmount(v: unknown): number {
    if (v == null || v === '') return 0;
    const n = Number(String(v).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : 0;
  }
}
