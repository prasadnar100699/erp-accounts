// src/modules/accounting/sync/repositories/purchase.repository.ts
import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CommercialInvoice } from '../../integration/entities/commercial-invoice.entity';
import { CommercialInvoiceDetail } from '../../integration/entities/commercial-invoice-detail.entity';
import { PaymentWaitingList } from '../../integration/entities/payment-waiting-list.entity';
import { SupplierMaster } from '../../integration/entities/supplier-master.entity';
import { PurchaseInvoiceQueueDto } from '../../sync/dto/purchase-invoice-queue.dto';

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
      INNER JOIN commercial_invoice ci
        ON ci.commercial_invoice_key = d.commercial_invoice_key
      WHERE ci.sup_prof_inv_key = (
        SELECT source_ci.sup_prof_inv_key
        FROM commercial_invoice source_ci
        WHERE source_ci.commercial_invoice_key = ?
        LIMIT 1
      )
        AND UPPER(REPLACE(TRIM(ci.shipment_status), '_', '-')) = 'GRN-DONE'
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
    // The queue is SPI-driven, not commercial-invoice-driven. A single SPI can
    // have several commercial invoices; select exactly one GRN-DONE CI as the
    // UI/action handle while keeping the SPI as the accounting source identity.
    const rows = await this.dataSource.query(
      `
      WITH eligible_ci AS (
        SELECT
          ci.*,
          ROW_NUMBER() OVER (
            PARTITION BY ci.sup_prof_inv_key
            ORDER BY ci.invoice_date ASC, ci.commercial_invoice_key ASC
          ) AS spi_row_num
        FROM commercial_invoice ci
        WHERE ci.sup_prof_inv_key IS NOT NULL
          AND UPPER(REPLACE(TRIM(ci.shipment_status), '_', '-')) = 'GRN-DONE'
          AND NOT EXISTS (
            SELECT 1
            FROM commercial_invoice already_posted
            WHERE already_posted.sup_prof_inv_key = ci.sup_prof_inv_key
              AND IFNULL(already_posted.accounting_posted, 0) = 1
          )
      )
      SELECT
        ci.commercial_invoice_key AS invoiceId,
        ci.invoice_number         AS invoiceNumber,
        spi.sup_prof_inv_key      AS proformaInvoiceId,
        COALESCE(NULLIF(TRIM(spi.custom_spfi_number), ''),
                 NULLIF(TRIM(spi.sup_prof_inv_no), '')) AS proformaInvoiceNumber,
        spi.gross_amount          AS proformaInvoiceTotalAmount,
        spi.payable_amount        AS proformaInvoicePayableAmount,
        ci.invoice_date           AS invoiceDate,
        (SELECT MAX(pwl_created.created_at)
           FROM payment_waiting_list pwl_created
          WHERE pwl_created.supplier_key = ci.supplier_key
            AND (pwl_created.company_key = ci.company_key OR pwl_created.company_key IS NULL)
            AND IFNULL(pwl_created.deleted, 0) = 0
            AND (
              (
                UPPER(TRIM(COALESCE(pwl_created.against_type, ''))) = 'SPI'
                AND CONVERT(TRIM(pwl_created.invoice_number) USING utf8mb4)
                      COLLATE utf8mb4_unicode_ci =
                    CAST(spi.sup_prof_inv_key AS CHAR CHARACTER SET utf8mb4)
                      COLLATE utf8mb4_unicode_ci
              )
              OR
              (
                UPPER(TRIM(COALESCE(pwl_created.against_type, ''))) <> 'SPI'
                AND CONVERT(pwl_created.invoice_number USING utf8mb4)
                      COLLATE utf8mb4_unicode_ci =
                    CONVERT(ci.invoice_number USING utf8mb4)
                      COLLATE utf8mb4_unicode_ci
              )
            )
        )                         AS invoiceCreationDate,
        ci.supplier_key           AS supplierKey,
        supplier.supplier_name    AS supplierName,
        COALESCE(spi.gross_amount, 0) AS totalAmount,
        ci.tax_amount             AS taxAmount,
        COALESCE(spi.gross_amount, ci.gross_amount, 0) AS grossAmount,
        ci.company_key            AS companyKey,
        0                         AS accountingPosted,
        NULL                      AS accountingPostedAt,
        NULL                      AS journalEntryId,
        ci.payment_approval_status AS paymentApprovalStatus,
        ci.shipment_status        AS shipmentStatus,
        cm.currency_code          AS currencyCode
      FROM eligible_ci ci
      INNER JOIN sup_prof_inv spi
        ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
      LEFT JOIN supplier_master supplier
        ON supplier.supplier_key = ci.supplier_key
      LEFT JOIN purchase_order po
        ON po.purchase_order_key = spi.purchase_order_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = po.currency_key
        AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE ci.spi_row_num = 1
      ORDER BY ci.invoice_date DESC, spi.sup_prof_inv_key DESC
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
      invoiceId: Number(row.invoiceId), // representative GRN-DONE CI id for existing detail/post endpoints
      invoiceNumber: row.invoiceNumber,
      proformaInvoiceId: Number(row.proformaInvoiceId),
      proformaInvoiceNumber: row.proformaInvoiceNumber ?? null,
      proformaInvoiceTotalAmount: row.proformaInvoiceTotalAmount != null ? Number(row.proformaInvoiceTotalAmount) : null,
      proformaInvoicePayableAmount: row.proformaInvoicePayableAmount != null ? Number(row.proformaInvoicePayableAmount) : null,
      invoiceDate: row.invoiceDate,
      invoiceCreationDate: row.invoiceCreationDate ?? null,
      supplierKey: Number(row.supplierKey),
      supplierName: row.supplierName,
      totalAmount: Number(row.totalAmount ?? 0),
      taxAmount: Number(row.taxAmount ?? 0),
      grossAmount: Number(row.grossAmount ?? 0),
      companyKey: Number(row.companyKey ?? 0),
      accountingPosted: false,
      accountingPostedAt: undefined,
      journalEntryId: undefined,
      paymentApprovalStatus: row.paymentApprovalStatus ?? undefined,
      shipmentStatus: row.shipmentStatus ?? undefined,
      currencyCode: row.currencyCode ? String(row.currencyCode).trim().toUpperCase() : null,
      localCurrency: null,
      invoiceFxRate: null,
      fxRateMissing: false,
      ledgerCreated,
      ledgerName,
    }));
  }

  /** Invoice creation timestamp from the related payment_waiting_list row. */
  public async getInvoiceCreationDate(invoiceId: number): Promise<Date | string | null> {
    const rows = await this.dataSource.query(
      `SELECT MAX(pwl.created_at) AS invoiceCreationDate
         FROM commercial_invoice ci
         INNER JOIN sup_prof_inv spi
           ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
          AND spi.company_key = ci.company_key
          AND spi.supplier_key = ci.supplier_key
         INNER JOIN payment_waiting_list pwl
           ON pwl.supplier_key = ci.supplier_key
          AND (pwl.company_key = ci.company_key OR pwl.company_key IS NULL)
          AND IFNULL(pwl.deleted, 0) = 0
          AND (
            (
              UPPER(TRIM(COALESCE(pwl.against_type, ''))) = 'SPI'
              AND CONVERT(TRIM(pwl.invoice_number) USING utf8mb4)
                    COLLATE utf8mb4_unicode_ci =
                  CAST(spi.sup_prof_inv_key AS CHAR CHARACTER SET utf8mb4)
                    COLLATE utf8mb4_unicode_ci
            )
            OR
            (
              UPPER(TRIM(COALESCE(pwl.against_type, ''))) <> 'SPI'
              AND CONVERT(pwl.invoice_number USING utf8mb4)
                    COLLATE utf8mb4_unicode_ci =
                  CONVERT(ci.invoice_number USING utf8mb4)
                    COLLATE utf8mb4_unicode_ci
            )
          )
        WHERE ci.commercial_invoice_key = ?`,
      [invoiceId],
    );
    return rows?.[0]?.invoiceCreationDate ?? null;
  }

  /** Returns the authoritative SPI financials and all its GRN-DONE CI keys. */
  public async getProformaInvoicePostingData(proformaInvoiceId: number): Promise<{
    proformaInvoiceId: number;
    proformaInvoiceNumber: string | null;
    grossAmount: number;
    taxAmount: number;
    commercialInvoiceIds: number[];
  }> {
    const rows = await this.dataSource.query(
      `
      SELECT
        spi.sup_prof_inv_key AS proformaInvoiceId,
        COALESCE(NULLIF(TRIM(spi.custom_spfi_number), ''),
                 NULLIF(TRIM(spi.sup_prof_inv_no), '')) AS proformaInvoiceNumber,
        spi.gross_amount AS grossAmount,
        COALESCE(SUM(ci.tax_amount), 0) AS taxAmount,
        GROUP_CONCAT(ci.commercial_invoice_key) AS commercialInvoiceIds
      FROM sup_prof_inv spi
      INNER JOIN commercial_invoice ci
        ON ci.sup_prof_inv_key = spi.sup_prof_inv_key
       AND UPPER(REPLACE(TRIM(ci.shipment_status), '_', '-')) = 'GRN-DONE'
      WHERE spi.sup_prof_inv_key = ?
      GROUP BY spi.sup_prof_inv_key, spi.custom_spfi_number, spi.sup_prof_inv_no, spi.gross_amount
      LIMIT 1
      `,
      [proformaInvoiceId],
    );
    const row = rows?.[0];
    if (!row) {
      throw new NotFoundException(`Supplier proforma invoice ${proformaInvoiceId} has no GRN-DONE commercial invoice.`);
    }
    return {
      proformaInvoiceId: Number(row.proformaInvoiceId),
      proformaInvoiceNumber: row.proformaInvoiceNumber ? String(row.proformaInvoiceNumber).trim() : null,
      grossAmount: Number(row.grossAmount ?? 0),
      taxAmount: Number(row.taxAmount ?? 0),
      commercialInvoiceIds: String(row.commercialInvoiceIds ?? '').split(',').map(Number).filter(Number.isFinite),
    };
  }

  /** Mark duplicate-confirmed SPI rows as posted without overwriting an existing journal id. */
  public async markProformaDuplicate(proformaInvoiceId: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE commercial_invoice
          SET accounting_posted = 1,
              accounting_posted_at = COALESCE(accounting_posted_at, NOW())
        WHERE sup_prof_inv_key = ?
          AND UPPER(REPLACE(TRIM(shipment_status), '_', '-')) = 'GRN-DONE'`,
      [proformaInvoiceId],
    );
  }

  /** Mark every commercial invoice under one SPI posted as one accounting liability. */
  public async markProformaPosted(
    proformaInvoiceId: number,
    journalEntryId: number,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE commercial_invoice
          SET accounting_posted = 1,
              accounting_posted_at = NOW(),
              journal_entry_id = ?
        WHERE sup_prof_inv_key = ?
          AND UPPER(REPLACE(TRIM(shipment_status), '_', '-')) = 'GRN-DONE'`,
      [journalEntryId, proformaInvoiceId],
    );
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
        NULLIF(TRIM(spi.custom_spfi_number), '') AS proformaInvoiceNumber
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

  /** Return beneficiary bank-detail IDs configured for a bank-master key.
   * bankId in AP payments is bank_master.bank_key, not bank_details_key.
   */
  public async getBeneficiaryDetailsKeysByBankKey(bankKey: number): Promise<number[]> {
    const rows = await this.dataSource.query(
      `SELECT bank_details_key
         FROM bank_details
        WHERE bank_key = ?
          AND module_key = 0
          AND UPPER(TRIM(module_name)) = 'BENEFICIARY'
          AND (active_status = 1 OR active_status IS NULL)
        ORDER BY is_primary DESC, bank_details_key ASC`,
      [bankKey],
    );
    return (rows ?? []).map((row: any) => Number(row.bank_details_key)).filter((id: number) => Number.isFinite(id));
  }

  /** Load the source payment-waiting row used to generate an AP bank slip. */
  public async getPaymentWaiting(waitingId: number): Promise<PaymentWaitingList | null> {
    return this.dataSource.getRepository(PaymentWaitingList).findOne({
      where: { payment_waiting_id: waitingId },
    });
  }

  /** Resolve the selected company beneficiary account from a bank-master key. */
  public async getCompanyBank(bankKey: number, companyKey?: number): Promise<any | null> {
    const rows = await this.dataSource.query(
      `SELECT
          bd.bank_details_key,
          bd.bank_key,
          bd.bank_branch_name,
          bd.account_number,
          bd.account_holder_name,
          bd.swift_code,
          bd.ifsc_code,
          bd.iban_code,
          bd.bank_address,
          bd.bank_currency,
          bd.company_key,
          bd.is_primary,
          bd.active_status
         FROM bank_details bd
        WHERE bd.bank_key = ?
          AND bd.module_key = 0
          AND UPPER(TRIM(bd.module_name)) = 'BENEFICIARY'
          AND (bd.active_status = 1 OR bd.active_status IS NULL)
          AND (? IS NULL OR bd.company_key = ?)
        ORDER BY bd.is_primary DESC, bd.bank_details_key ASC
        LIMIT 1`,
      [bankKey, companyKey ?? null, companyKey ?? null],
    );
    return rows?.[0] ?? null;
  }

  /** Resolve a bank-master record from the users database. */
  public async getBankMaster(bankKey: number): Promise<any | null> {
    const rows = await this.usersDataSource.query(
      `SELECT bank_key, bank_name
         FROM \`${this.userDb}\`.bank_master
        WHERE bank_key = ?
          AND (active_status = 1 OR active_status IS NULL)
          AND (delete_flag = 0 OR delete_flag IS NULL)
        LIMIT 1`,
      [bankKey],
    );
    return rows?.[0] ?? null;
  }

  /**
   * Mark matching commercial invoices after the bank slip is generated.
   * Only approved rows are transitioned; rejected/other workflow states are
   * deliberately left untouched. The payment-waiting row is updated separately
   * by PaymentWaitingRepository.
   */
  public async markBankSlipGeneratedOnCommercialInvoice(
    invoiceNumber: string,
    supplierKey: number,
    companyKey?: number,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE commercial_invoice
          SET payment_approval_status = 'BANK_SLIP_GENERATED'
        WHERE invoice_number = ?
          AND supplier_key = ?
          AND (? IS NULL OR company_key = ?)
          AND UPPER(TRIM(COALESCE(payment_approval_status, ''))) = 'APPROVED'`,
      [invoiceNumber, supplierKey, companyKey ?? null, companyKey ?? null],
    );
  }

}
