// src/modules/accounting/coa-import/services/coa-party-import.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import * as XLSX from 'xlsx';

import { CoaImportRepository } from '../repository/coa-import.repository';
import { CoaImportPreviewDto } from '../dto/coa-import-preview.dto';
import { CoaImportRowResultDto } from '../dto/coa-import-row.dto';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';
import { SupplierMaster } from '../../integration/entities/supplier-master.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { SupplierCoaMapping } from '../../entities/supplier-coa-mapping.entity';
import { ApSupplierAccount } from '../../entities/ap-supplier-account.entity';
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';
import {
  PARTY_CONFIG,
  PARTY_COL,
  PARTY_TEMPLATE_HEADERS,
  PartyType,
} from '../config/party-ledger.config';

const chunk = <T,>(arr: T[], size = 1000): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

interface LinkStats {
  linked: number;
  skipped: number;
}

/** Extra fields carried on the row for opening balance. */
export interface PartyImportRow extends CoaImportRowResultDto {
  partyKey: number | null;
  openingDebit: number;
  openingCredit: number;
}

@Injectable()
export class CoaPartyImportService {
  constructor(
    private readonly importRepo: CoaImportRepository,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
  ) {}

  /**
   * Parse the minimal party template.
   * Fixed COA fields are injected from PARTY_CONFIG (not read from the sheet).
   */
  parsePartyFile(type: PartyType, buffer: Buffer): PartyImportRow[] {
    const cfg = PARTY_CONFIG[type];
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const sheetName =
      wb.SheetNames.find((n) => n.toLowerCase() !== 'instructions') ?? wb.SheetNames[0];
    if (!sheetName) throw new BadRequestException('The uploaded file has no worksheet.');

    const raw: unknown[][] = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
      header: 1,
      raw: true,
      defval: '',
    });

    const rows: PartyImportRow[] = [];

    for (let i = 1; i < raw.length; i++) {
      const row = raw[i];
      if (!row || row.length === 0) continue;

      const accountCode = this.cellText(row[PARTY_COL.CODE]);
      // Skip completely blank rows
      if (!accountCode && !this.cellText(row[PARTY_COL.NAME]) && !this.cellText(row[PARTY_COL.PARTY_KEY])) {
        continue;
      }

      const partyKeyRaw = Number(String(row[PARTY_COL.PARTY_KEY] ?? '').trim());
      const partyKey = Number.isInteger(partyKeyRaw) && partyKeyRaw > 0 ? partyKeyRaw : null;

      const openingDebit = this.cellAmount(row[PARTY_COL.OPENING_DEBIT]);
      const openingCredit = this.cellAmount(row[PARTY_COL.OPENING_CREDIT]);

      rows.push({
        rowNumber: i + 1,
        accountCode,
        accountName: this.cellText(row[PARTY_COL.NAME]),
        // Forced from config – sheet no longer carries these columns
        accountType: cfg.accountType,
        isGroup: false,
        parentCode: cfg.parentFallbackCode,
        normalBalance: cfg.normalBalance,
        currency: this.cellText(row[PARTY_COL.CURRENCY]) || undefined,
        allowPosting: true,
        description: this.cellText(row[PARTY_COL.DESCRIPTION]) || undefined,
        isActive: this.cellBool(row[PARTY_COL.IS_ACTIVE], true),
        status: 'VALID',
        errors: [],
        partyKey,
        openingDebit,
        openingCredit,
      });
    }

    return rows;
  }

  async validate(type: PartyType, buffer: Buffer, options: ImportCoaOptionsDto) {
    const cfg = PARTY_CONFIG[type];
    const rows = this.parsePartyFile(type, buffer);
    if (rows.length === 0) {
      throw new BadRequestException('The sheet has no data rows.');
    }

    const keys = [...new Set(rows.map((r) => r.partyKey).filter((k): k is number => !!k))];
    const master = await this.loadMasterKeys(type, keys);

    const seenCodes = new Set<string>();
    const seenKeys = new Set<number>();
    const results: PartyImportRow[] = [];

    for (const row of rows) {
      const errors: string[] = [];
      const codeKey = row.accountCode.trim().toUpperCase();

      if (!row.accountCode?.trim()) {
        errors.push('Account Code is required (fill it in the template).');
      }
      if (!row.accountName?.trim()) {
        errors.push('Account Name is required.');
      }
      if (seenCodes.has(codeKey)) {
        errors.push('Duplicate Account Code in this sheet.');
      }
      if (codeKey) seenCodes.add(codeKey);

      // Party key checks
      if (!row.partyKey) {
        errors.push('Party Key is required (use the downloaded template).');
      } else {
        if (!master.has(row.partyKey)) {
          errors.push(`${cfg.label} ${row.partyKey} was not found (or is inactive) in the master.`);
        }
        if (seenKeys.has(row.partyKey)) {
          errors.push(`Duplicate Party Key ${row.partyKey} in this sheet.`);
        }
        seenKeys.add(row.partyKey);
      }

      // Opening balance validation
      if (row.openingDebit < 0) errors.push('Opening Debit cannot be negative.');
      if (row.openingCredit < 0) errors.push('Opening Credit cannot be negative.');
      // Both allowed; net will be used when posting (or you can tighten later)

      // Already exists in COA?
      let alreadyExists = false;
      let existingAccountId: number | undefined;
      // Lightweight lookup via repository helper if available; otherwise skip detailed check here
      // (full check still happens in postBatch / updateExisting flow)

      const result: PartyImportRow = {
        ...row,
        currency: row.currency || options.defaultCurrency || 'INR',
        status: errors.length > 0 ? 'ERROR' : 'VALID',
        errors,
        alreadyExists,
        existingAccountId,
        partyKey: row.partyKey,
        openingDebit: row.openingDebit,
        openingCredit: row.openingCredit,
      };
      results.push(result);
    }

    // Second pass: resolve alreadyExists via a simple batch if needed
    // (kept light – CoaImportRepository handles the real create/update)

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

  async confirm(type: PartyType, buffer: Buffer, options: ImportCoaOptionsDto) {
    const { preview, keyByRow, master, partyRows } = await this.validate(type, buffer, options);

    if (!preview.canProceed) {
      throw new BadRequestException({
        message: 'Cannot import: the sheet has errors. Fix them and validate again.',
        preview,
      });
    }

    const validRows = partyRows.filter((r) => r.status === 'VALID');
    const stats: LinkStats = { linked: 0, skipped: 0 };

    const result = await this.importRepo.postBatch(validRows, options, async (qr, codeToId) => {
      if (type === 'SUPPLIER') {
        await this.linkSuppliers(qr, validRows, keyByRow, codeToId, options, stats);
      } else {
        await this.linkClients(qr, validRows, keyByRow, codeToId, master, options, stats);
      }

      // Opening balances – stub. Wire to your journal / opening-balance service here.
      await this.postOpeningBalances(qr, validRows, codeToId);
    });

    return {
      success: true,
      created: result.created,
      updated: result.updated,
      total: validRows.length,
      groupCount: preview.groupCount,
      ledgerCount: preview.ledgerCount,
      partiesLinked: stats.linked,
      partiesSkipped: stats.skipped,
      accountIds: result.accountIds,
    };
  }

  /* ───────────── opening balance (stub) ───────────── */

  /**
   * Post opening debit/credit for each ledger.
   * TODO: replace with a call to your JournalService / OpeningBalanceService.
   * Typical entry for a creditor:
   *   Dr  Opening Balance Equity (or Suspense)
   *   Cr  Creditor ledger
   * (or the reverse if Opening Debit is used)
   */
  private async postOpeningBalances(
    qr: QueryRunner,
    rows: PartyImportRow[],
    codeToId: Map<string, number>,
  ) {
    for (const row of rows) {
      const debit = row.openingDebit || 0;
      const credit = row.openingCredit || 0;
      if (debit === 0 && credit === 0) continue;

      const accountId = codeToId.get(row.accountCode.trim().toUpperCase());
      if (!accountId) continue;

      // Example placeholder – implement against your journal tables:
      // await journalService.createOpeningEntry(qr, {
      //   accountId,
      //   debit,
      //   credit,
      //   currency: row.currency,
      //   narration: `Opening balance – ${row.accountName}`,
      // });
    }
  }

  /* ───────────── linking ───────────── */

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

      const mapping = await mapRepo.findOne({ where: { supplierKey } });
      if (!mapping) {
        await mapRepo.save(mapRepo.create({ supplierKey, coaAccountId: accountId }));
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

      const acc = await accRepo.findOne({ where: { supplierKey } });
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
        where: { client_id: clientId },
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

  private async loadMasterKeys(type: PartyType, keys: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    for (const part of chunk(keys)) {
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

  private recount(p: CoaImportPreviewDto): CoaImportPreviewDto {
    const valid = p.rows.filter((r) => r.status === 'VALID');
    p.validRows = valid.length;
    p.errorRows = p.rows.length - valid.length;
    p.groupCount = valid.filter((r) => r.isGroup).length;
    p.ledgerCount = valid.filter((r) => !r.isGroup).length;
    p.canProceed = valid.length === p.rows.length && valid.length > 0;
    return p;
  }

  private cellText(v: unknown): string {
    if (v == null) return '';
    return String(v).trim();
  }

  private cellBool(v: unknown, defaultVal: boolean): boolean {
    if (v == null || v === '') return defaultVal;
    if (typeof v === 'boolean') return v;
    const s = String(v).trim().toUpperCase();
    if (['YES', 'Y', 'TRUE', '1'].includes(s)) return true;
    if (['NO', 'N', 'FALSE', '0'].includes(s)) return false;
    return defaultVal;
  }

  private cellAmount(v: unknown): number {
    if (v == null || v === '') return 0;
    const n = Number(String(v).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : 0;
  }
}