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
  ) {}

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
      throw new NotFoundException(`Inventory Extraction Fault: Invoice key ${invoiceId} could not be resolved.`);
    }

    return invoice;
  }

  /**
   * Retrieves all granular line items referenced within an active invoice breakdown.
   */
  public async getInvoiceLines(invoiceId: number): Promise<CommercialInvoiceDetail[]> {
    return this.dataSource
      .createQueryBuilder(CommercialInvoiceDetail, 'detail')
      .where('detail.commercial_invoice_key = :invoiceId', { invoiceId })
      .getMany();
  }

  /**
   * Directly extracts explicit vendor identities from corporate registries.
   */
  public async getSupplier(supplierKey: number): Promise<SupplierMaster | null> {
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
      .andWhere('(pwl.deleted = :notDeleted OR pwl.deleted IS NULL)', { notDeleted: false })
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
  public async markPosted(invoiceId: number, journalEntryId: number): Promise<void> {
    this.logger.log(`Securing idempotency boundaries for Invoice: ${invoiceId}. Linking Journal ID: ${journalEntryId}`);
    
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

  public async getPendingInvoiceQueue(): Promise<PurchaseInvoiceQueueDto[]> {

      return this.dataSource
          .createQueryBuilder(CommercialInvoice, 'ci')

          .leftJoin(
              SupplierMaster,
              'supplier',
              'supplier.supplier_key = ci.supplier_key',
          )

          .select([
              'ci.commercial_invoice_key AS invoiceId',

              'ci.invoice_number AS invoiceNumber',

              'ci.invoice_date AS invoiceDate',

              'ci.supplier_key AS supplierKey',

              'supplier.supplier_name AS supplierName',

              'ci.total_amount AS totalAmount',

              'ci.tax_amount AS taxAmount',

              'ci.gross_amount AS grossAmount',

              'ci.company_key AS companyKey',

              'ci.accounting_posted AS accountingPosted',

              'ci.accounting_posted_at AS accountingPostedAt',

              'ci.journal_entry_id AS journalEntryId',

              'ci.payment_approval_status AS paymentApprovalStatus',

              'ci.shipment_status AS shipmentStatus',
          ])

          .where('IFNULL(ci.accounting_posted,0)=0')

          .andWhere('ci.shipment_status=:shipment', {

              shipment: 'GRN-DONE',

          })

          .orderBy('ci.invoice_date', 'DESC')

          .getRawMany();
  }

  public async getInvoiceCurrency(invoiceId: number): Promise<string> {
    const keyRow = await this.dataSource.query(
      `
      SELECT po.currency_key AS currencyKey
      FROM commercial_invoice ci
      JOIN sup_prof_inv spi ON spi.sup_prof_inv_key = ci.sup_prof_inv_key
      JOIN purchase_order po ON po.purchase_order_key = spi.purchase_order_key
      WHERE ci.commercial_invoice_key = ?
      `,
      [invoiceId],
    );

    const currencyKey = keyRow?.[0]?.currencyKey;
    if (!currencyKey) {
      this.logger.warn(`No currency_key resolved for invoice ${invoiceId}; defaulting to BIF.`);
      return 'BIF';
    }

    const currencyRow = await this.usersDataSource.query(
      `SELECT currency_code AS currencyCode FROM currency_master WHERE currency_key = ?`,
      [currencyKey],
    );

    return currencyRow?.[0]?.currencyCode ?? 'BIF';
  }
}