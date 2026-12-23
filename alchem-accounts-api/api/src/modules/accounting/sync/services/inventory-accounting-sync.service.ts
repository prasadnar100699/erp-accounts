import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import { SupplierLedgerService } from '../../posting/services/supplier-ledger.service';
import { PostingHelper } from '../../posting/helpers/posting.helper';

export type InventorySourceType = 'OPENING_STOCK' | 'STOCK_ADJUSTMENT' | 'SUPPLIER_MATERIAL_RETURN';

/**
 * Bridges the operational inventory database to the accounting posting engine.
 * The accounting database keeps a durable per-source audit row for every item
 * discovered and every posting attempt. Posting itself remains event-mapping
 * driven: missing/inactive event mappings fail visibly instead of guessing COA.
 */
@Injectable()
export class InventoryAccountingSyncService {
  private readonly logger = new Logger(InventoryAccountingSyncService.name);
  private historyReady?: Promise<void>;

  constructor(
    @InjectDataSource('inventory') private readonly inventoryDb: DataSource,
    @InjectDataSource('default') private readonly accountsDb: DataSource,
    private readonly eventPosting: EventPostingService,
    private readonly supplierLedgerService: SupplierLedgerService,
  ) {}

  private async ensureHistoryTable(): Promise<void> {
    if (!this.historyReady) {
      this.historyReady = this.accountsDb.query(`
        CREATE TABLE IF NOT EXISTS inventory_accounting_posting_history (
          id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          source_type VARCHAR(40) NOT NULL,
          source_id VARCHAR(100) NOT NULL,
          source_number VARCHAR(120) NULL,
          source_date DATETIME NULL,
          posting_date DATE NULL,
          company_key VARCHAR(100) NULL,
          supplier_key BIGINT NULL,
          amount DECIMAL(19,4) NOT NULL DEFAULT 0,
          currency VARCHAR(12) NULL,
          narration TEXT NULL,
          posting_status ENUM('PENDING','POSTED','FAILED','BLOCKED') NOT NULL DEFAULT 'PENDING',
          event_code VARCHAR(60) NULL,
          journal_entry_id BIGINT NULL,
          voucher_number VARCHAR(100) NULL,
          attempt_count INT NOT NULL DEFAULT 0,
          last_error TEXT NULL,
          source_snapshot JSON NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uq_inventory_source (source_type, source_id),
          KEY idx_inventory_status (posting_status),
          KEY idx_inventory_date (source_date),
          KEY idx_inventory_company (company_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `).then(() => undefined);
    }
    await this.historyReady;
    const columns = await this.accountsDb.query(
      `SELECT COUNT(*) AS total FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inventory_accounting_posting_history'
         AND COLUMN_NAME = 'posting_date'`,
    );
    if (Number(columns?.[0]?.total || 0) === 0) {
      await this.accountsDb.query(
        `ALTER TABLE inventory_accounting_posting_history ADD COLUMN posting_date DATE NULL AFTER source_date`,
      );
    }
  }

  private async saveHistory(row: any, status: 'PENDING'|'POSTED'|'FAILED'|'BLOCKED', error?: string, journal?: any) {
    await this.ensureHistoryTable();
    await this.accountsDb.query(`
      INSERT INTO inventory_accounting_posting_history
      (source_type, source_id, source_number, source_date, posting_date, company_key, supplier_key,
       amount, currency, narration, posting_status, event_code, journal_entry_id,
       voucher_number, attempt_count, last_error, source_snapshot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON DUPLICATE KEY UPDATE
        source_number=VALUES(source_number), source_date=VALUES(source_date),
        posting_date=COALESCE(VALUES(posting_date), posting_date),
        company_key=VALUES(company_key), supplier_key=VALUES(supplier_key),
        amount=VALUES(amount), currency=VALUES(currency), narration=VALUES(narration),
        posting_status=VALUES(posting_status), event_code=VALUES(event_code),
        journal_entry_id=COALESCE(VALUES(journal_entry_id), journal_entry_id),
        voucher_number=COALESCE(VALUES(voucher_number), voucher_number),
        attempt_count=IF(VALUES(posting_status)='PENDING', attempt_count+1, attempt_count), last_error=VALUES(last_error),
        source_snapshot=VALUES(source_snapshot), updated_at=CURRENT_TIMESTAMP
    `, [row.sourceType, String(row.sourceId), row.sourceNumber ?? null, row.date ?? null,
      row.postingDate ?? null, row.companyKey == null ? null : String(row.companyKey), row.supplierKey ?? null,
      Number(row.amount || 0), row.currency ?? null, row.narration ?? null, status,
      row.eventCode ?? null, journal?.journalEntryId ?? null, journal?.voucherNumber ?? null,
      error ?? null, JSON.stringify(row.snapshot ?? row)]);
  }

  private async getExisting(sourceType: InventorySourceType, sourceId: string) {
    await this.ensureHistoryTable();
    const rows = await this.accountsDb.query(
      `SELECT * FROM inventory_accounting_posting_history WHERE source_type=? AND source_id=? LIMIT 1`,
      [sourceType, sourceId],
    );
    return rows?.[0] ?? null;
  }



  private validatePostingDate(value?: string): string {
    if (!value) {
      throw new BadRequestException('postingDate is required. Select the accounting posting date before creating a journal.');
    }
    const date = value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
      throw new BadRequestException('Invalid postingDate. Use YYYY-MM-DD.');
    }
    return date;
  }

  private async postOne(row: any, postingDate: string) {
    row.postingDate = postingDate;
    this.logger.log(`Inventory accounting post ${row.sourceType}:${row.sourceId} using posting date ${postingDate} (source date ${row.date ?? 'n/a'}).`);
    const existing = await this.getExisting(row.sourceType, String(row.sourceId));
    if (existing?.posting_status === 'POSTED' && existing?.journal_entry_id) {
      return { ...row, postingStatus: 'POSTED', journalEntryId: Number(existing.journal_entry_id), voucherNumber: existing.voucher_number, skipped: true };
    }
    await this.saveHistory(row, 'PENDING');
    try {
      const result = await this.eventPosting.postEvent(row.eventCode, {
        reference_id: Number(row.sourceId),
        reference_no: String(row.sourceNumber ?? row.sourceId),
        invoice_number: String(row.sourceNumber ?? row.sourceId),
        invoice_date: row.date ? new Date(row.date) : undefined,
        posting_date: row.postingDate,
        company_key: row.companyKey == null ? undefined : String(row.companyKey),
        company_id: Number(row.companyKey) || 1,
        supplier_key: row.supplierKey ? Number(row.supplierKey) : undefined,
        supplier_id: row.supplierKey ? Number(row.supplierKey) : undefined,
        supplier_name: row.supplierName,
        amount: Number(row.amount), net_amount: Number(row.netAmount ?? row.amount),
        tax_amount: Number(row.taxAmount ?? 0), total_amount: Number(row.totalAmount ?? row.amount),
        narration: row.narration,
        description: row.narration,
        use_narration_for_line_description: true,
        currency: row.currency,
        exchange_rate: Number(row.exchangeRate || 1),
        warehouse_key: row.warehouseKey,
        department_key: row.departmentKey,
        adjustment_type: row.adjustmentType,
        adjustment_direction: row.direction,
        source_type: row.sourceType,
      });
      await this.saveHistory(row, 'POSTED', undefined, result);
      return { ...row, postingStatus: 'POSTED', ...result };
    } catch (e: any) {
      const message = e?.message || 'Unknown posting error';
      await this.saveHistory(row, 'FAILED', message);
      this.logger.error(`Inventory posting failed ${row.sourceType}:${row.sourceId}: ${message}`);
      return { ...row, postingStatus: 'FAILED', error: message };
    }
  }

  private async loadOpeningStock(): Promise<any[]> {
    const rows = await this.inventoryDb.query(`
      SELECT id, company_key, supplier_key, currency_key, department_key, warehouse_key,
             product_key, batchname, lotno, quantity, unit_price, fob_amount, fob_total,
             opening_date, transaction_date, status, type, reason, price_reflected
      FROM opening_stock WHERE UPPER(status)='APPROVED' AND UPPER(COALESCE(type,''))='IN'
    `);
    return rows.map((r: any) => {
      const amount = Number(r.fob_total || 0) || Number(r.quantity || 0) * Number(r.unit_price || r.fob_amount || 0);
      const date = r.transaction_date || r.opening_date;
      const narration = `Opening stock ${r.batchname || r.lotno || `product ${r.product_key}`} | Qty ${r.quantity || 0} | ${r.reason || 'Opening balance'}`;
      return { sourceType: 'OPENING_STOCK', sourceId: r.id, sourceNumber: `OPENING-${r.id}`, date,
        companyKey: r.company_key, supplierKey: r.supplier_key, amount, netAmount: amount, totalAmount: amount,
        currency: undefined, narration, eventCode: 'OPENING_STOCK', snapshot: r };
    });
  }

  private async loadStockAdjustments(): Promise<any[]> {
    const rows = await this.inventoryDb.query(`
      SELECT sa.stock_adjustment_key, sa.stock_adjustment_no, sa.adjustment_date,
             sa.adjustment_type, sa.company_key, sa.department_key, sa.warehouse_key,
             sa.gross_amount, sa.reason, sa.status, sa.type,
             COALESCE(NULLIF(SUM(sad.total_amount), 0), sa.gross_amount, 0) AS posting_amount
      FROM stock_adjustment sa
      LEFT JOIN stock_adjustment_details sad ON sad.stock_adjustment_key=sa.stock_adjustment_key
      WHERE sa.status=3 AND NOT (sa.adjustment_type=14 AND UPPER(COALESCE(sa.type,''))='OUT')
      GROUP BY sa.stock_adjustment_key, sa.stock_adjustment_no, sa.adjustment_date,
               sa.adjustment_type, sa.company_key, sa.department_key, sa.warehouse_key,
               sa.gross_amount, sa.reason, sa.status, sa.type
    `);
    return rows.map((r: any) => {
      const direction = String(r.type || '').toUpperCase();
      const amount = Number(r.posting_amount || 0);
      const narration = `Stock adjustment ${r.stock_adjustment_no || r.stock_adjustment_key} | ${direction} | Type ${r.adjustment_type} | ${r.reason || 'Stock adjustment'}`;
      return { sourceType: 'STOCK_ADJUSTMENT', sourceId: r.stock_adjustment_key,
        sourceNumber: r.stock_adjustment_no || `ADJ-${r.stock_adjustment_key}`, date: r.adjustment_date,
        companyKey: r.company_key, amount, netAmount: amount, totalAmount: amount,
        narration, direction, adjustmentType: r.adjustment_type, warehouseKey: r.warehouse_key,
        departmentKey: r.department_key, eventCode: direction === 'IN' ? 'STOCK_ADJUSTMENT_IN' : 'STOCK_ADJUSTMENT_OUT', snapshot: r };
    });
  }

  private async loadSupplierReturns(): Promise<any[]> {
    const rows = await this.inventoryDb.query(`
      SELECT supplier_material_return_id, supplier_material_return_no, return_date,
             company_key, supplier_key, grand_total, invoice_subtotal, other_amount,
             purchase_foreign_tax, status, stock_reflected, commercial_invoice_key,
             return_reason, reason, remark
      FROM supplier_material_return
      WHERE status=3
    `);
    return rows.map((r: any) => {
      const amount = Number(r.grand_total || r.invoice_subtotal || 0);
      const narration = `Supplier material return ${r.supplier_material_return_no} | ${r.return_reason || r.reason || r.remark || 'Material returned to supplier'}`;
      return { sourceType: 'SUPPLIER_MATERIAL_RETURN', sourceId: r.supplier_material_return_id,
        sourceNumber: r.supplier_material_return_no, date: r.return_date, companyKey: r.company_key,
        supplierKey: r.supplier_key, amount, netAmount: Number(r.invoice_subtotal || amount),
        taxAmount: Number(r.purchase_foreign_tax || 0), totalAmount: amount, narration,
        eventCode: 'PURCHASE_MATERIAL_RETURN', stockReflected: Number(r.stock_reflected) === 1, snapshot: r };
    });
  }

  /** Read-only posting preview using the same event mapping rows as posting. */
  public async getPreview(sourceType: InventorySourceType, sourceId: number) {
    const rows = await this.getQueue(sourceType);
    const row = rows.find((item: any) => String(item.sourceId) === String(sourceId));
    if (!row) throw new NotFoundException(`${sourceType} record ${sourceId} not found in the eligible inventory queue.`);

    const mappings = await this.accountsDb.getRepository(AccountingEventMappingLine)
      .createQueryBuilder('mapping')
      .leftJoinAndSelect('mapping.chartOfAccount', 'account')
      .innerJoinAndSelect('mapping.accountingEvent', 'event')
      .where('event.eventCode = :eventCode', { eventCode: row.eventCode })
      .andWhere('event.isActive = 1')
      .andWhere('mapping.isActive = 1')
      .orderBy('mapping.sequence', 'ASC')
      .getMany();

    const snapshot = row.snapshot || {};
    const preview: any[] = [];
    for (const mapping of mappings) {
      let account: ChartOfAccount | null = mapping.chartOfAccount || null;
      const source = String(mapping.dynamicSource || '').toUpperCase();
      let predicted: { code: string; name: string } | null = null;
      if (mapping.isDynamic && ['SUPPLIER_LEDGER', 'AGENT_LEDGER'].includes(source) && row.supplierKey) {
        const ledgerId = await this.supplierLedgerService.findExistingLedger(Number(row.supplierKey));
        account = ledgerId ? await this.accountsDb.getRepository(ChartOfAccount).findOne({ where: { id: Number(ledgerId) } }) : null;
        if (!account) {
          const supplierRows = await this.inventoryDb.query('SELECT supplier_name FROM supplier_master WHERE supplier_key = ? LIMIT 1', [row.supplierKey]);
          const supplierName = supplierRows?.[0]?.supplier_name || `Supplier ${row.supplierKey}`;
          predicted = { code: this.supplierLedgerService.buildLedgerCode(Number(row.supplierKey)), name: `Creditors - ${supplierName}` };
        }
      }
      if (!account && !predicted) continue;
      let amount = mapping.fixedAmount != null ? Number(mapping.fixedAmount) : Number((mapping.sourceField && (row[mapping.sourceField] ?? snapshot[mapping.sourceField])) ?? row.amount ?? 0);
      if (mapping.amountModifier) {
        const modifier = String(mapping.amountModifier).toUpperCase();
        if (modifier === 'NEGATIVE') amount *= -1;
        else if (modifier === 'ABS') amount = Math.abs(amount);
        else if (modifier === 'ROUND') amount = PostingHelper.round(amount);
      }
      amount = PostingHelper.round(amount);
      if (amount <= 0) continue;
      const code = account?.code || predicted?.code;
      const name = account?.name || predicted?.name;
      preview.push({
        entry_type: mapping.entryType, account_id: account?.id ?? null,
        account_code: code, account_name: name, account: `${code} - ${name}`,
        amount, particulars: mapping.description || account?.description || name,
        description: mapping.description || account?.description || name,
        ledger_source: account ? 'EXISTING' : 'PREDICTED', is_predicted: !account,
      });
    }
    const totalDebit = preview.filter((line) => line.entry_type === 'DEBIT').reduce((sum, line) => sum + Number(line.amount || 0), 0);
    const totalCredit = preview.filter((line) => line.entry_type === 'CREDIT').reduce((sum, line) => sum + Number(line.amount || 0), 0);
    return {
      transaction: { source_type: row.sourceType, source_id: row.sourceId, reference_no: row.sourceNumber, transaction_date: row.date, amount: row.amount, posting_status: row.postingStatus },
      narration: row.narration || `${row.sourceType} - ${row.sourceNumber || row.sourceId}`,
      accountingPreview: preview,
      totals: { totalDebit, totalCredit, isBalanced: Math.abs(totalDebit - totalCredit) < 0.01 },
    };
  }

  public async getQueue(sourceType?: InventorySourceType) {
    await this.ensureHistoryTable();
    const [opening, adjustments, returns] = await Promise.all([
      !sourceType || sourceType === 'OPENING_STOCK' ? this.loadOpeningStock() : [],
      !sourceType || sourceType === 'STOCK_ADJUSTMENT' ? this.loadStockAdjustments() : [],
      !sourceType || sourceType === 'SUPPLIER_MATERIAL_RETURN' ? this.loadSupplierReturns() : [],
    ]);
    const all = [...opening, ...adjustments, ...returns];
    // Persist every eligible source record in Accounts DB before posting. Batch
    // inserts avoid 10k round trips for large opening-stock imports.
    for (let offset = 0; offset < all.length; offset += 400) {
      const batch = all.slice(offset, offset + 400);
      const tuples = batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(',');
      const values = batch.flatMap((row: any) => [
        row.sourceType, String(row.sourceId), row.sourceNumber ?? null, row.date ?? null, null,
        row.companyKey == null ? null : String(row.companyKey), row.supplierKey ?? null,
        Number(row.amount || 0), row.narration ?? null,
        row.sourceType === 'SUPPLIER_MATERIAL_RETURN' && row.stockReflected !== true ? 'BLOCKED' : 'PENDING',
        row.eventCode ?? null, JSON.stringify(row.snapshot ?? row),
      ]);
      await this.accountsDb.query(`INSERT IGNORE INTO inventory_accounting_posting_history
        (source_type, source_id, source_number, source_date, posting_date, company_key, supplier_key, amount, narration, posting_status, event_code, source_snapshot)
        VALUES ${tuples}`, values);
    }
    for (const row of all) {
      if (row.sourceType === 'SUPPLIER_MATERIAL_RETURN' && row.stockReflected === true) {
        await this.accountsDb.query(`UPDATE inventory_accounting_posting_history SET posting_status='PENDING', last_error=NULL WHERE source_type=? AND source_id=? AND posting_status='BLOCKED'`, [row.sourceType, String(row.sourceId)]);
      }
    }
    const history = await this.accountsDb.query(`SELECT source_type, source_id, posting_status, journal_entry_id, voucher_number, last_error FROM inventory_accounting_posting_history`);
    const byKey = new Map<string, any>(history.map((h: any) => [`${h.source_type}:${h.source_id}`, h] as [string, any]));
    return all.map((r: any) => {
      const h = byKey.get(`${r.sourceType}:${r.sourceId}`);
      return { ...r, postingStatus: h?.posting_status || (r.sourceType === 'SUPPLIER_MATERIAL_RETURN' && r.stockReflected !== true ? 'BLOCKED' : 'PENDING'), journalEntryId: h?.journal_entry_id ? Number(h.journal_entry_id) : null,
        voucherNumber: h?.voucher_number || null, lastError: h?.last_error || null,
        alreadyPosted: h?.posting_status === 'POSTED' };
    });
  }

  public async getHistory(params: { skip?: number; limit?: number; sourceType?: string; status?: string } = {}) {
    await this.ensureHistoryTable();
    const skip = Math.max(0, Number(params.skip || 0));
    const limit = Math.min(200, Math.max(1, Number(params.limit || 50)));
    const where: string[] = [];
    const values: any[] = [];
    if (params.sourceType) { where.push('source_type=?'); values.push(params.sourceType); }
    if (params.status) { where.push('posting_status=?'); values.push(params.status); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const count = await this.accountsDb.query(`SELECT COUNT(*) AS total FROM inventory_accounting_posting_history ${clause}`, values);
    const rows = await this.accountsDb.query(`SELECT * FROM inventory_accounting_posting_history ${clause} ORDER BY updated_at DESC LIMIT ? OFFSET ?`, [...values, limit, skip]);
    return { success: true, total: Number(count?.[0]?.total || 0), skip, limit, rows };
  }

  public async postOneById(sourceType: InventorySourceType, sourceId: number, postingDate?: string) {
    if (!Number.isInteger(sourceId) || sourceId <= 0) throw new BadRequestException('A positive source ID is required.');
    const rows = await this.getQueue(sourceType);
    const row = rows.find((r: any) => String(r.sourceId) === String(sourceId));
    if (!row) throw new NotFoundException(`${sourceType} record ${sourceId} is not eligible for posting (not approved, not reflected, or not found).`);
    if (row.postingStatus === 'BLOCKED') throw new BadRequestException('Supplier return cannot be posted until stock_reflected = 1.');
    if (!Number(row.amount || 0)) throw new BadRequestException('Cannot post an inventory transaction with zero valuation.');
    return this.postOne(row, this.validatePostingDate(postingDate));
  }

  public async postPending(sourceType?: InventorySourceType, batchLimit = 100, postingDate?: string) {
    // Validate once before processing any records: never fall back to source_date
    // or the server timestamp when the user did not submit an accounting date.
    const effectivePostingDate = this.validatePostingDate(postingDate);
    const rows = await this.getQueue(sourceType);
    const eligible = rows.filter((r: any) => !r.alreadyPosted && r.postingStatus !== 'BLOCKED' && Number(r.amount || 0) > 0);
    eligible.sort((a: any, b: any) => (a.postingStatus === 'PENDING' ? 0 : 1) - (b.postingStatus === 'PENDING' ? 0 : 1));
    const pending = eligible.slice(0, Math.min(500, Math.max(1, Number(batchLimit) || 100)));
    const results: any[] = [];
    for (const row of pending) results.push(await this.postOne(row, effectivePostingDate));
    return { total: pending.length, success: results.filter((r: any) => r.postingStatus === 'POSTED').length,
      failed: results.filter((r: any) => r.postingStatus === 'FAILED').length, remaining: Math.max(0, eligible.length - pending.length), results };
  }
}
