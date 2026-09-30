// src/modules/accounting/coa-import/services/coa-party-template.service.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import * as XLSX from 'xlsx';

import { ChartOfAccount } from '../../entities/coa.entity';
import { SupplierMaster } from '../../integration/entities/supplier-master.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { CurrenciesService } from '../../currency/services/currencies.service';
import {
  PARTY_CONFIG,
  PARTY_TEMPLATE_HEADERS,
  PartyType,
  buildPartyLedgerCode,
} from '../config/party-ledger.config';

interface PartyRow {
  key: number;
  name: string;
  currency: string;
}

const chunk = <T,>(arr: T[], size = 1000): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

@Injectable()
export class CoaPartyTemplateService {
  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    private readonly currenciesService: CurrenciesService,
  ) {}

  /**
   * Minimal template:
   * Account Code | Account Name | Currency | Opening Debit | Opening Credit |
   * Description | Is Active (YES/NO) | Party Key
   *
   * Account Code is left blank for the user to fill.
   * Fixed COA fields (type, group, parent, normal balance, allow posting)
   * are applied at import time.
   */
  async generate(type: PartyType, opts: { onlyMissing?: boolean } = {}): Promise<Buffer> {
    const cfg = PARTY_CONFIG[type];
    let parties = type === 'SUPPLIER' ? await this.loadSuppliers() : await this.loadClients();

    const parent = await this.resolveParent(type);
    const parentCode = parent?.code ?? cfg.parentFallbackCode;

    if (opts.onlyMissing) {
      // Skip parties that already have a mapped COA account
      const existingKeys = await this.loadAlreadyMappedKeys(type);
      parties = parties.filter((p) => !existingKeys.has(p.key));
    }

    const rows: (string | number | null)[][] = [[...PARTY_TEMPLATE_HEADERS]];

    for (const p of parties) {
      rows.push([
        '',                                    // Account Code – user fills
        `${cfg.namePrefix}${p.name}`,          // Account Name
        p.currency,                            // Currency (resolved ISO)
        '',                                    // Opening Debit
        '',                                    // Opening Credit
        cfg.description,                       // Description
        'YES',                                 // Is Active
        p.key,                                 // Party Key
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [16, 40, 10, 14, 14, 36, 16, 12].map((wch) => ({ wch }));

    const instr = XLSX.utils.aoa_to_sheet([
      [`${cfg.label} Ledgers — Import Instructions`],
      [''],
      [`1. One row per ${cfg.label.toLowerCase()} from the master.`],
      ['2. Fill Account Code yourself. Do NOT change Party Key — it links the ledger to the master.'],
      ['3. You may edit Account Name, Currency, Description, Is Active, or delete rows you do not want.'],
      ['4. Opening Debit / Opening Credit are optional. Use numbers only (leave blank or 0 if none).'],
      ['5. For creditors, Opening Credit is the usual balance (amount owed to the supplier).'],
      [`6. Parent "${cfg.parentName}" (${parentCode}) is applied automatically; do not put it in the sheet.`],
      ['7. Already-imported Party Keys are rejected unless "Update existing" is on. Use ?onlyMissing=true to skip them.'],
      ['8. Import with the matching endpoint (suppliers / clients) so the party mapping is created too.'],
    ]);
    instr['!cols'] = [{ wch: 110 }];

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

  /** Party keys that already have a COA mapping (used by onlyMissing). */
  private async loadAlreadyMappedKeys(type: PartyType): Promise<Set<number>> {
    const set = new Set<number>();
    if (type === 'SUPPLIER') {
      // Prefer mapping table; fall back to nothing if entity not available in this context
      try {
        const rows = await this.coaRepo.manager
          .getRepository('SupplierCoaMapping' as any)
          .createQueryBuilder('m')
          .select('m.supplierKey', 'k')
          .getRawMany();
        rows.forEach((r: any) => set.add(Number(r.k)));
      } catch {
        /* ignore – onlyMissing will be less accurate */
      }
    }
    return set;
  }

  private async currencyResolver() {
    const map = new Map<string, string>();
    try {
      const list = await this.currenciesService.getCurrencies();
      for (const c of list) {
        map.set(String(c.currency_key), String(c.currency_code).toUpperCase());
      }
    } catch {
      /* fall through */
    }
    return (raw?: string | null) => {
      const v = String(raw ?? '').trim();
      if (!v) return 'BIF';
      // Multi-currency masters store "2,3,6" – take the first key only
      const firstKey = v.split(',')[0].trim();
      return map.get(firstKey) ?? map.get(v) ?? 'BIF';
    };
  }

  private async loadSuppliers(): Promise<PartyRow[]> {
    const toCode = await this.currencyResolver();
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
      currency: toCode(s.supplier_currency),
    }));
  }

  private async loadClients(): Promise<PartyRow[]> {
    const list = await this.salesDs
      .getRepository(ClientMaster)
      .createQueryBuilder('c')
      .where('c.activeStatus = 1')
      .orderBy('c.clientId', 'ASC')
      .getMany();

    return list.map((c) => ({
      key: Number(c.clientId),
      name: (c.clientName || 'Unknown Client').trim(),
      currency: 'BIF',
    }));
  }
}