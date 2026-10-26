// src/modules/accounting/coa-import/services/coa-party-template.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as XLSX from 'xlsx';

import { ChartOfAccount } from '../../entities/coa.entity';
import { SupplierMaster } from '../../integration/entities/supplier-master.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { CompanyService } from '../../company/company.service';
import {
  PARTY_CONFIG,
  PARTY_TEMPLATE_HEADERS,
  PartyType,
} from '../config/party-ledger.config';

interface PartyRow {
  key: number;
  name: string;
  currency: string;
}

@Injectable()
export class CoaPartyTemplateService {
  private readonly logger = new Logger(CoaPartyTemplateService.name);

  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    private readonly companyService: CompanyService,
  ) {}

  /**
   * Safe company currency for templates.
   * Never throws — falls back to empty string so the sheet still downloads.
   */
  private async resolveCompanyCurrency(): Promise<string> {
    try {
      const currency = await this.companyService.getDefaultCurrency();
      return (currency || '').trim().toUpperCase();
    } catch (err) {
      this.logger.warn(
        `Company default_currency not available for template: ${(err as Error).message}`,
      );
      return ''; // user can fill Currency column manually
    }
  }

  /**
   * Template columns:
   * Account Code | Account Name | Currency | Opening Debit | Opening Credit |
   * Description | Is Active (YES/NO) | Party Key
   *
   * Parent group is chosen in the UI (not in the sheet).
   * Account Code is left blank for the user to fill.
   * Currency is pre-filled from company profile default_currency when available.
   */
  async generate(
    type: PartyType,
    opts: { onlyMissing?: boolean } = {},
  ): Promise<Buffer> {
    const cfg = PARTY_CONFIG[type];
    const companyCurrency = await this.resolveCompanyCurrency();

    let parties =
      type === 'SUPPLIER'
        ? await this.loadSuppliers(companyCurrency)
        : await this.loadClients(companyCurrency);

    const parent = await this.resolveParent(type);
    const parentCode = parent?.code ?? cfg.parentFallbackCode;

    if (opts.onlyMissing) {
      const existingKeys = await this.loadAlreadyMappedKeys(type);
      parties = parties.filter((p) => !existingKeys.has(p.key));
    }

    const rows: (string | number | null)[][] = [[...PARTY_TEMPLATE_HEADERS]];

    for (const p of parties) {
      rows.push([
        '', // Account Code – user fills
        `${cfg.namePrefix}${p.name}`,
        p.currency, // company default currency (or blank if not configured)
        '', // Opening Debit
        '', // Opening Credit
        cfg.description,
        'YES',
        p.key, // Party Key – do not change
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [16, 40, 10, 14, 14, 36, 16, 12].map((wch) => ({ wch }));

    const instr = XLSX.utils.aoa_to_sheet([
      [`${cfg.label} Ledgers — Import Instructions`],
      [''],
      [`1. One row per ${cfg.label.toLowerCase()} from the master.`],
      [
        '2. Fill Account Code yourself. Do NOT change Party Key — it links the ledger to the master.',
      ],
      [
        '3. You may edit Account Name, Currency, Description, Is Active, or delete rows you do not want.',
      ],
      [
        '4. Currency is pre-filled from the company profile default currency when available. Change per row if needed.',
      ],
      [
        '5. Opening Debit / Opening Credit are optional. Numbers only (blank or 0 if none). Prefer one side only.',
      ],
      [
        '6. For suppliers (creditors), Opening Credit is the usual balance (amount owed). For clients, Opening Debit is usual.',
      ],
      [
        `7. Parent group is selected in the UI after upload (default suggestion: "${cfg.parentName}" / ${parentCode}). Do not put parent in this sheet.`,
      ],
      [
        '8. After upload: select parent → Preview (editable) → optional re-download → Post.',
      ],
      [
        '9. All non-zero openings are posted as ONE Opening journal voucher offset to Opening Balance Equity.',
      ],
      [
        '10. This does not create purchase/sales invoices or change AP/AR operational outstanding.',
      ],
      [
        '11. Use ?onlyMissing=true on template download to skip parties that already have a COA mapping.',
      ],
    ]);
    instr['!cols'] = [{ wch: 110 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Chart of Accounts');
    XLSX.utils.book_append_sheet(wb, instr, 'Instructions');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /**
   * Export current session rows as Excel (after UI edits).
   */
  exportSessionRows(
    type: PartyType,
    rows: Array<{
      accountCode: string;
      accountName: string;
      currency?: string;
      openingDebit?: number;
      openingCredit?: number;
      description?: string;
      isActive?: boolean;
      partyKey?: number;
    }>,
  ): Buffer {
    const cfg = PARTY_CONFIG[type];
    const data: (string | number | null)[][] = [[...PARTY_TEMPLATE_HEADERS]];

    for (const r of rows) {
      data.push([
        r.accountCode || '',
        r.accountName || '',
        r.currency || '',
        r.openingDebit && r.openingDebit > 0 ? r.openingDebit : '',
        r.openingCredit && r.openingCredit > 0 ? r.openingCredit : '',
        r.description || '',
        r.isActive === false ? 'NO' : 'YES',
        r.partyKey ?? '',
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = [16, 40, 10, 14, 14, 36, 16, 12].map((wch) => ({ wch }));

    const instr = XLSX.utils.aoa_to_sheet([
      [`${cfg.label} Ledgers — Session Export`],
      [''],
      ['This file reflects the current preview session (including UI edits).'],
      ['Re-upload is not required — use Post on the session in the application.'],
    ]);
    instr['!cols'] = [{ wch: 100 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Chart of Accounts');
    XLSX.utils.book_append_sheet(wb, instr, 'Instructions');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  private async resolveParent(type: PartyType): Promise<ChartOfAccount | null> {
    const cfg = PARTY_CONFIG[type];
    const byName = await this.coaRepo.findOne({
      where: { name: cfg.parentName, is_group: true } as any,
    });
    if (byName) return byName;
    return this.coaRepo.findOne({
      where: { code: cfg.parentFallbackCode, is_group: true } as any,
    });
  }

  private async loadAlreadyMappedKeys(type: PartyType): Promise<Set<number>> {
    const set = new Set<number>();
    if (type === 'SUPPLIER') {
      try {
        const rows = await this.coaRepo.manager
          .getRepository('SupplierCoaMapping' as any)
          .createQueryBuilder('m')
          .select('m.supplierKey', 'k')
          .getRawMany();
        rows.forEach((r: any) => set.add(Number(r.k)));
      } catch {
        /* onlyMissing less accurate */
      }
    } else {
      try {
        const rows = await this.coaRepo.manager.query(
          `SELECT DISTINCT client_id AS k FROM ar_debtor_account WHERE ledger_account_id IS NOT NULL`,
        );
        rows.forEach((r: any) => set.add(Number(r.k)));
      } catch {
        /* ignore */
      }
    }
    return set;
  }

  private async loadSuppliers(companyCurrency: string): Promise<PartyRow[]> {
    const list = await this.inventoryDs
      .getRepository(SupplierMaster)
      .createQueryBuilder('s')
      .where('s.active_status = 1')
      .andWhere('(s.is_delete = 0 OR s.is_delete IS NULL)')
      .orderBy('s.supplier_key', 'ASC')
      .getMany();

    return list.map((s) => ({
      key: Number(s.supplier_key),
      name: (s.supplier_name || `Supplier ${s.supplier_key}`).trim(),
      currency: companyCurrency,
    }));
  }

  private async loadClients(companyCurrency: string): Promise<PartyRow[]> {
    const list = await this.salesDs
      .getRepository(ClientMaster)
      .createQueryBuilder('c')
      .where('c.activeStatus = 1')
      .orderBy('c.clientId', 'ASC')
      .getMany();

    return list.map((c) => ({
      key: Number(c.clientId),
      name: (c.clientName || 'Unknown Client').trim(),
      currency: companyCurrency,
    }));
  }
}