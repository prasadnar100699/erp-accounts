// src/modules/accounting/sync/repositories/purchase.repository.ts
import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CommercialInvoice } from '../../integration/entities/commercial-invoice.entity';
import { CommercialInvoiceDetail } from '../../integration/entities/commercial-invoice-detail.entity';
import { PaymentWaitingList } from '../../integration/entities/payment-waiting-list.entity';
import { SupplierMaster } from '../../integration/entities/supplier-master.entity';
import { PurchaseInvoiceQueueDto } from '../dto/purchase-invoice-queue.dto';

@Injectable()
export class PurchaseRepository {
  private readonly logger = new Logger(PurchaseRepository.name);

  constructor(
    @InjectDataSource('inventory')
    private readonly dataSource: DataSource,

    @InjectDataSource('users')
    private readonly usersDataSource: DataSource,

    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
  ) {}

  private get userDb(): string {
    return (
      process.env.USER_DB_NAME?.trim() ||
      process.env.USER_SERVICE_DB_NAME?.trim() ||
      'alchem_user_service'
    );
  }

  /**
   * Retrieves a single Commercial Invoice header record, joining with Supplier metrics.
   */
  public async getInvoice(invoiceId: number): Promise<CommercialInvoice> {
    const invoice = await this.dataSource
      .createQueryBuilder(CommercialInvoice, 'invoice')
      .leftJoinAndSelect('invoice.supplier', 'supplier')
      .where('invoice.commercial_invoice_key = :invoiceId', { invoiceId })
      .getOne();

    if (!invoice) {
      throw new NotFoundException(
        `Inventory Extraction Fault: Invoice key ${invoiceId} could not be resolved.`,
      );
    }

    return invoice;
  }

  /**
   * Retrieves all granular line items referenced within an active invoice breakdown.
   */
  public async getInvoiceLines(
    invoiceId: number,
  ): Promise<CommercialInvoiceDetail[]> {
    return this.dataSource
      .createQueryBuilder(CommercialInvoiceDetail, 'detail')
      .where('detail.commercial_invoice_key = :invoiceId', { invoiceId })
      .getMany();
  }

  /**
   * Sums line-level amounts from commercial_invoice_details.
   * hasLines=false when the invoice has no detail rows, so callers
   * can fall back to header values.
   */
  public async getInvoiceLineTotals(invoiceId: number): Promise<{
    hasLines: boolean;
    linesAmount: number; // pre-tax goods value
    linesTax: number;
    linesNet: number; // amount + tax per line
  }> {
    const rows = await this.dataSource.query(
      `
      SELECT
        COUNT(*)                       AS lineCount,
        COALESCE(SUM(d.amount), 0)     AS linesAmount,
        COALESCE(SUM(d.tax_amount), 0) AS linesTax,
        COALESCE(SUM(d.net_amount), 0) AS linesNet
      FROM commercial_invoice_details d
      WHERE d.commercial_invoice_key = ?
      `,
      [invoiceId],
    );

    const r = rows?.[0] ?? {};
    return {
      hasLines: Number(r.lineCount ?? 0) > 0,
      linesAmount: Number(r.linesAmount ?? 0),
      linesTax: Number(r.linesTax ?? 0),
      linesNet: Number(r.linesNet ?? 0),
    };
  }

  /**
   * Directly extracts explicit vendor identities from corporate registries.
   */
  public async getSupplier(
    supplierKey: number,
  ): Promise<SupplierMaster | null> {
    return this.dataSource
      .createQueryBuilder(SupplierMaster, 'supplier')
      .where('supplier.supplier_key = :supplierKey', { supplierKey })
      .getOne();
  }

  /**
   * Resolves un-posted corporate liabilities that match automated approval triggers.
   */
  public async getPendingInvoices(): Promise<CommercialInvoice[]> {
    return this.dataSource
      .createQueryBuilder(CommercialInvoice, 'invoice')
      .innerJoin(
        PaymentWaitingList,
        'pwl',
        'pwl.invoice_number = invoice.invoice_number AND pwl.supplier_key = invoice.supplier_key',
      )
      .where('invoice.accounting_posted = :postedState', { postedState: 0 })
      .andWhere('(pwl.deleted = :notDeleted OR pwl.deleted IS NULL)', {
        notDeleted: false,
      })
      .andWhere(
        '(pwl.status = :approvedStatus OR pwl.payment_status = :readyStatus)',
        {
          approvedStatus: 'APPROVED',
          readyStatus: 'READY_FOR_PAYMENT',
        },
      )
      .getMany();
  }

  /**
   * Flags downstream sub-ledger tables that corporate liabilities have been structured
   * into immutable journal contexts, preventing overlapping double-posting updates.
   */
  public async markPosted(
    invoiceId: number,
    journalEntryId: number,
  ): Promise<void> {
    this.logger.log(
      `Securing idempotency boundaries for Invoice: ${invoiceId}. Linking Journal ID: ${journalEntryId}`,
    );

    await this.dataSource
      .createQueryBuilder()
      .update(CommercialInvoice)
      .set({
        accounting_posted: true,
        accounting_posted_at: () => 'NOW()',
        journal_entry_id: journalEntryId,
      })
      .where('commercial_invoice_key = :invoiceId', { invoiceId })
      .execute();
  }

  /**
   * Pending purchase queue for Posting Center.
   * Includes invoice currency_code resolved via PO → currency_master.
   * invoiceFxRate / localCurrency / fxRateMissing are filled by the service layer
   * (ApSyncRepository) so FX logic stays in one place.
   */
  public async getPendingInvoiceQueue(ledgerStatus: string = 'ALL'): Promise<PurchaseInvoiceQueueDto[]> {
    const rows = await this.dataSource.query(
      `
      SELECT
        ci.commercial_invoice_key AS invoiceId,
        ci.invoice_number         AS invoiceNumber,
        ci.sup_prof_inv_key       AS proformaInvoiceId,
        COALESCE(NULLIF(TRIM(spi.sup_prof_inv_no), ''), NULLIF(TRIM(spi.custom_spfi_number), '')) AS proformaInvoiceNumber,
        spi.gross_amount         AS proformaInvoiceTotalAmount,
        spi.payable_amount       AS proformaInvoicePayableAmount,
        ci.invoice_date           AS invoiceDate,
        ci.supplier_key           AS supplierKey,
        supplier.supplier_name    AS supplierName,
        ci.total_amount           AS totalAmount,
        ci.tax_amount             AS taxAmount,
        ci.gross_amount           AS grossAmount,
        ci.company_key            AS companyKey,
        ci.accounting_posted      AS accountingPosted,
        ci.accounting_posted_at   AS accountingPostedAt,
        ci.journal_entry_id       AS journalEntryId,
        ci.payment_approval_status AS paymentApprovalStatus,
        ci.shipment_status        AS shipmentStatus,
        cm.currency_code          AS currencyCode
      FROM commercial_invoice ci
      LEFT JOIN supplier_master supplier
        ON supplier.supplier_key = ci.supplier_key
      LEFT JOIN sup_prof_inv spi
        ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
      LEFT JOIN purchase_order po
        ON po.purchase_order_key = spi.purchase_order_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = po.currency_key
        AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE IFNULL(ci.accounting_posted, 0) = 0
        AND ci.shipment_status = 'GRN-DONE'
      ORDER BY ci.invoice_date DESC
      `,
    );

    const companyKeys = Array.from(new Set(rows.map((row: any) => String(row.companyKey)).filter(Boolean)));
    const supplierKeys = Array.from(new Set(rows.map((row: any) => Number(row.supplierKey)).filter((id: number) => Number.isFinite(id))));
    const ledgerMappings = new Map<string, { ledgerName: string | null }>();

    if (companyKeys.length && supplierKeys.length) {
      const companyPlaceholders = companyKeys.map(() => '?').join(', ');
      const supplierPlaceholders = supplierKeys.map(() => '?').join(', ');
      const canonicalRows = await this.accountsDataSource.query(
        `SELECT m.company_key, m.party_id AS supplier_key, c.name AS ledger_name
           FROM party_coa_mapping m
           LEFT JOIN chart_of_accounts c ON c.id = m.coa_account_id
          WHERE m.party_type = 'SUPPLIER'
            AND m.is_active = 1
            AND m.company_key IN (${companyPlaceholders})
            AND m.party_id IN (${supplierPlaceholders})`,
        [...companyKeys, ...supplierKeys],
      );
      for (const mapping of canonicalRows) {
        ledgerMappings.set(`${String(mapping.company_key)}:${Number(mapping.supplier_key)}`, { ledgerName: mapping.ledger_name ?? null });
      }

      const legacyRows = await this.accountsDataSource.query(
        `SELECT d.company_key, d.supplier_key, c.name AS ledger_name
           FROM supplier_coa_mapping d
           LEFT JOIN chart_of_accounts c ON c.id = d.coa_account_id
          WHERE d.company_key IN (${companyPlaceholders})
            AND d.supplier_key IN (${supplierPlaceholders})`,
        [...companyKeys, ...supplierKeys],
      );
      for (const mapping of legacyRows) {
        const key = `${String(mapping.company_key)}:${Number(mapping.supplier_key)}`;
        if (!ledgerMappings.has(key)) ledgerMappings.set(key, { ledgerName: mapping.ledger_name ?? null });
      }
    }

    const mappedRows = rows.map((row: any) => {
      const mapping = ledgerMappings.get(`${String(row.companyKey)}:${Number(row.supplierKey)}`);
      return { row, ledgerCreated: !!mapping, ledgerName: mapping?.ledgerName ?? null };
    });
    const normalizedLedgerStatus = String(ledgerStatus || 'ALL').toUpperCase();
    const filteredRows = normalizedLedgerStatus === 'MISSING'
      ? mappedRows.filter((item) => !item.ledgerCreated)
      : normalizedLedgerStatus === 'CREATED'
        ? mappedRows.filter((item) => item.ledgerCreated)
        : mappedRows;

    return filteredRows.map(({ row, ledgerCreated, ledgerName }) => ({
      invoiceId: Number(row.invoiceId),
      invoiceNumber: row.invoiceNumber,
      proformaInvoiceId: row.proformaInvoiceId != null ? Number(row.proformaInvoiceId) : null,
      proformaInvoiceNumber: row.proformaInvoiceNumber ?? null,
      proformaInvoiceTotalAmount: row.proformaInvoiceTotalAmount != null ? Number(row.proformaInvoiceTotalAmount) : null,
      proformaInvoicePayableAmount: row.proformaInvoicePayableAmount != null ? Number(row.proformaInvoicePayableAmount) : null,
      invoiceDate: row.invoiceDate,
      supplierKey: Number(row.supplierKey),
      supplierName: row.supplierName,
      totalAmount: Number(row.totalAmount ?? 0),
      taxAmount: Number(row.taxAmount ?? 0),
      grossAmount: Number(row.grossAmount ?? 0),
      companyKey: Number(row.companyKey ?? 0),
      accountingPosted: !!row.accountingPosted,
      accountingPostedAt: row.accountingPostedAt ?? undefined,
      journalEntryId:
        row.journalEntryId != null ? Number(row.journalEntryId) : undefined,
      paymentApprovalStatus: row.paymentApprovalStatus ?? undefined,
      shipmentStatus: row.shipmentStatus ?? undefined,
      currencyCode: row.currencyCode
        ? String(row.currencyCode).trim().toUpperCase()
        : null,
      // Enriched later by PurchaseSyncService from company profile
      localCurrency: null,
      invoiceFxRate: null,
      fxRateMissing: false,
      ledgerCreated,
      ledgerName,
    }));
  }

  /** Resolve the parent supplier proforma invoice for narration and AP references. */
  public async getProformaInvoiceReference(invoiceId: number): Promise<{
    proformaInvoiceId: number | null;
    proformaInvoiceNumber: string | null;
  }> {
    const rows = await this.dataSource.query(
      `
      SELECT
        ci.sup_prof_inv_key AS proformaInvoiceId,
        COALESCE(
          NULLIF(TRIM(spi.sup_prof_inv_no), ''),
          NULLIF(TRIM(spi.custom_spfi_number), '')
        ) AS proformaInvoiceNumber
      FROM commercial_invoice ci
      LEFT JOIN sup_prof_inv spi
        ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
      WHERE ci.commercial_invoice_key = ?
      LIMIT 1
      `,
      [invoiceId],
    );
    const row = rows?.[0];
    return {
      proformaInvoiceId: row?.proformaInvoiceId != null ? Number(row.proformaInvoiceId) : null,
      proformaInvoiceNumber: row?.proformaInvoiceNumber ? String(row.proformaInvoiceNumber).trim() : null,
    };
  }

  /**
   * Resolves invoice currency code via:
   * commercial_invoice → sup_prof_inv → purchase_order.currency_key → currency_master.
   * Returns null when unresolved (caller falls back to company local currency — no hardcoded BIF).
   */
  public async getInvoiceCurrency(invoiceId: number): Promise<string | null> {
    const keyRow = await this.dataSource.query(
      `
      SELECT po.currency_key AS currencyKey
      FROM commercial_invoice ci
      JOIN sup_prof_inv spi
        ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
      JOIN purchase_order po
        ON po.purchase_order_key = spi.purchase_order_key
      WHERE ci.commercial_invoice_key = ?
      LIMIT 1
      `,
      [invoiceId],
    );

    const currencyKey = keyRow?.[0]?.currencyKey;
    if (currencyKey == null) {
      this.logger.warn(
        `No currency_key resolved for invoice ${invoiceId}; caller will use company local currency.`,
      );
      return null;
    }

    const currencyRow = await this.usersDataSource.query(
      `
      SELECT currency_code AS currencyCode
      FROM \`${this.userDb}\`.currency_master
      WHERE currency_key = ?
        AND CAST(IFNULL(delete_flag, 0) AS UNSIGNED) = 0
      LIMIT 1
      `,
      [currencyKey],
    );

    const code = currencyRow?.[0]?.currencyCode;
    if (!code) {
      this.logger.warn(
        `currency_master has no code for currency_key=${currencyKey} (invoice ${invoiceId}).`,
      );
      return null;
    }

    return String(code).trim().toUpperCase();
  }
}