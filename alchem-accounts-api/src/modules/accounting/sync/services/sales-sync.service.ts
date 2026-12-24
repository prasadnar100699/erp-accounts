// src/modules/accounting/sync/services/sales-sync.service.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DataSource, QueryRunner, ObjectLiteral } from 'typeorm';
import { SalesRepository } from '../repositories/sales.repository';
import { ApSyncRepository } from '../repositories/ap-sync.repository';
import { CustomerLedgerService } from '../../posting/services/customer-ledger.service';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { SalesHead as SalesInvoice } from '../../integration/entities/sales-head.entity';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';

export interface SyncResult {
  invoiceId: number;
  invoiceNo: string | null;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED' | 'MISSING_CUSTOMER_LEDGER';
  customerLedgerSetup?: { clientId: number; customerName: string; companyKey: string; coaCode: string; parentId: number };
  journalEntryId?: number;
  error?: string;
  reason?: string;
}

export interface BulkSyncSummary {
  success: number;
  failed: number;
  skipped?: number;
  total: number;
  results: SyncResult[];
}

@Injectable()
export class SalesSyncService {
  private readonly logger = new Logger(SalesSyncService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly salesRepository: SalesRepository,
    private readonly apSyncRepository: ApSyncRepository,
    private readonly customerLedgerService: CustomerLedgerService,
    private readonly eventPostingService: EventPostingService,
  ) {}

  // ==================== LISTING ====================

  public async getPendingInvoices(params: any = {}) {
    const result = await this.salesRepository.getPendingInvoices(params);

    // Fill currency from company profile (repo leaves it null — no hardcoded BIF)
    const byCompany = new Map<number | undefined, string>();

    const data = await Promise.all(
      (result.data || []).map(async (row: any) => {
        const companyKey =
          row.company_key != null && row.company_key !== ''
            ? Number(row.company_key)
            : undefined;

        let currency = row.currency;
        if (!currency) {
          if (!byCompany.has(companyKey)) {
            try {
              const code =
                await this.apSyncRepository.getCompanyLocalCurrency(companyKey);
              byCompany.set(companyKey, code);
            } catch {
              byCompany.set(companyKey, null as any);
            }
          }
          currency = byCompany.get(companyKey) ?? null;
        }

        return { ...row, currency };
      }),
    );

    return { ...result, data };
  }

  public async getPendingCount(): Promise<number> {
    return this.salesRepository.getPendingCount();
  }

  // ==================== SYNC METHODS ====================

  public async syncInvoice(invoiceId: number): Promise<SyncResult> {
    this.logger.log(
      `Initiating accounting module ledger synchronization for Invoice ID: ${invoiceId}`,
    );

    // Cash invoices are posted ONLY by the Cashier module (Cash Desk → Receive).
    if (await this.salesRepository.isCashPaymentMode(invoiceId)) {
      this.logger.warn(`Invoice ${invoiceId} is Cash payment mode; skipped by sales sync.`);
      return {
        invoiceId,
        invoiceNo: null,
        status: 'SKIPPED',
        reason: "Cash payment mode — posted only from the Cashier module",
      };
    }

    const queryRunner: QueryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const invoice = await this.salesRepository.getInvoice(invoiceId);
      const lines = await this.salesRepository.getInvoiceLines(invoiceId);
      const discountAmount =
        await this.salesRepository.getInvoiceDiscount(invoiceId);

      this.validateInvoice(invoice, lines);

      // Interactive sales posting must not silently provision a customer ledger.
      // Return setup details so the user can create the COA and party mapping first.
      const clientId = Number(invoice.clientId);
      const companyKey = String(invoice.companyKey ?? '0');
      const existingCustomerLedger = await this.customerLedgerService.findExistingLedger(
        clientId,
        companyKey,
        queryRunner,
      );
      if (!existingCustomerLedger) {
        const customer = await this.customerLedgerService.loadCustomer(clientId);
        const parentGroup = await this.customerLedgerService.findAccountsReceivableParent(queryRunner);
        await queryRunner.rollbackTransaction();
        return {
          invoiceId,
          invoiceNo: invoice.salesInvNo,
          status: 'MISSING_CUSTOMER_LEDGER',
          customerLedgerSetup: {
            clientId,
            customerName: String((customer as any).clientName ?? (customer as any).client_name ?? `Customer ${clientId}`),
            companyKey,
            coaCode: this.customerLedgerService.buildLedgerCode(clientId, companyKey),
            parentId: Number(parentGroup.id),
          },
        };
      }

      const companyId = Number(invoice.companyKey) || undefined;
      const localCurrency =
        await this.apSyncRepository.getCompanyLocalCurrency(companyId);

      const postingContext = this.buildPostingContext(
        invoice,
        lines,
        discountAmount,
        localCurrency,
      );

      const operationalPostingResult =
        await this.eventPostingService.postSalesInvoice(postingContext, queryRunner);

      if (!operationalPostingResult?.journalEntryId) {
        throw new Error(
          `Accounting Core Engine Error: No journal entry id returned for invoice ${invoiceId}`,
        );
      }

      await this.salesRepository.markPosted(
        invoiceId,
        operationalPostingResult.journalEntryId,
      );

      await queryRunner.commitTransaction();

      this.logger.log(
        `Successfully synchronized Invoice ID: ${invoiceId} to Ledger Account.`,
      );
      return {
        invoiceId,
        invoiceNo: invoice.salesInvNo,
        status: 'SUCCESS',
        journalEntryId: operationalPostingResult.journalEntryId,
      };
    } catch (error: any) {
      await queryRunner.rollbackTransaction();

      const exceptionMessage =
        error.message || 'Unknown integration mapping pipeline error context';

      // Preserve the interactive COA setup response if a sales posting path
      // reaches the resolver-level guard rather than the initial preflight.
      const missingLedgerResponse = error?.response;
      if (
        missingLedgerResponse?.code === 'MISSING_CUSTOMER_LEDGER' &&
        missingLedgerResponse?.customerLedgerSetup
      ) {
        return {
          invoiceId,
          invoiceNo: null,
          status: 'MISSING_CUSTOMER_LEDGER',
          customerLedgerSetup: missingLedgerResponse.customerLedgerSetup,
          message: missingLedgerResponse.message,
        } as any;
      }

      this.logger.error(
        `Failed to complete structural accounting synchronization for Invoice ID: ${invoiceId}. Error: ${exceptionMessage}`,
      );

      await this.salesRepository.markFailed(invoiceId, exceptionMessage);

      return {
        invoiceId,
        invoiceNo: null,
        status: 'FAILED',
        error: exceptionMessage,
      };
    } finally {
      await queryRunner.release();
    }
  }

  public async syncPendingInvoices(): Promise<BulkSyncSummary> {
    this.logger.log(
      'Starting execution sweep sequence tracking pending sales entries...',
    );

    const pendingInvoices = await this.salesRepository.getAllPendingInvoices();

    const results: SyncResult[] = [];
    let successCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (const invoice of pendingInvoices) {
      const executionOutcome = await this.syncInvoice(invoice.salesInvId);
      results.push(executionOutcome);

      if (executionOutcome.status === 'SUCCESS') successCount++;
      else if (executionOutcome.status === 'SKIPPED') skippedCount++;
      else failedCount++;
    }

    return {
      success: successCount,
      failed: failedCount,
      skipped: skippedCount,
      total: pendingInvoices.length,
      results,
    };
  }

  public async syncInvoiceByNumber(invoiceNumber: string): Promise<SyncResult> {
    this.logger.log(
      `Resolving invoice synchronization query tracking code sequence: ${invoiceNumber}`,
    );
    const invoice =
      await this.salesRepository.getInvoiceByNumber(invoiceNumber);

    if (!invoice) {
      throw new NotFoundException(
        `Sales Lookup Boundary Violation: Reference code [${invoiceNumber}] could not be found.`,
      );
    }

    return this.syncInvoice(invoice.salesInvId);
  }

  public async getInvoiceDetails(invoiceId: number) {
    const invoice = await this.salesRepository.getInvoiceDetails(invoiceId);
    if (!invoice) throw new NotFoundException(`Invoice ${invoiceId} not found`);

    const totalAmount = Number(invoice.total_amount);
    const netAmount = Number(invoice.net_amount);
    const taxAmount = Number(invoice.tax_amount);
    const discountAmount =
      await this.salesRepository.getInvoiceDiscount(invoiceId);

    const isCashInvoice = String(invoice.invoice_type || '')
      .toUpperCase()
      .trim()
      .includes('CASH');

    const revenueAmount = totalAmount + discountAmount;
    const customerLedgerAmount = totalAmount + taxAmount;

    // const lines = await this.salesRepository.getInvoiceLines(invoiceId);
    // const cogsAmount = totalAmount > 0 ? totalAmount : 0;

    const companyId = Number(invoice.company_key) || undefined;
    let localCurrency: string | null = null;
    try {
      localCurrency =
        await this.apSyncRepository.getCompanyLocalCurrency(companyId);
    } catch {
      localCurrency = null;
    }

    // Build the preview from the same active accounting-event mappings used by posting.
    // Never substitute generic labels for the configured Chart of Accounts ledger.
    const mappingLines = await this.dataSource
      .getRepository(AccountingEventMappingLine)
      .createQueryBuilder('mapping')
      .leftJoinAndSelect('mapping.chartOfAccount', 'account')
      .innerJoinAndSelect('mapping.accountingEvent', 'event')
      .where('event.eventCode = :eventCode', { eventCode: 'SALES_INVOICE' })
      .andWhere('event.isActive = 1')
      .andWhere('mapping.isActive = 1')
      .orderBy('mapping.sequence', 'ASC')
      .getMany();

    const debtorMapping = await this.dataSource
      .getRepository(ARDebtorAccount)
      .findOne({
        where: {
          client_id: Number(invoice.client_id),
          company_key: String(invoice.company_key),
        } as any,
      });
    const customerLedger = debtorMapping?.ledger_account_id
      ? await this.dataSource.getRepository(ChartOfAccount).findOne({
          where: { id: Number(debtorMapping.ledger_account_id) },
        })
      : null;

    // If the customer ledger is not provisioned yet, predict the same code and
    // name that CustomerLedgerService.ensureCustomerLedger() will create.
    // This is display-only: preview must never create COA/AR mapping records.
    const predictedCustomerLedger = !isCashInvoice && !customerLedger
      ? {
          code: this.customerLedgerService.buildLedgerCode(Number(invoice.client_id)),
          name: `Debtors - ${invoice.customer_name || 'Unknown Client'}`,
        }
      : null;

    const accountingPreview: any[] = [];
    const context = this.buildPostingContext(
      await this.salesRepository.getInvoice(invoiceId),
      [],
      discountAmount,
      localCurrency || '',
    );

    for (const mapping of mappingLines) {
      let account: ChartOfAccount | null = mapping.chartOfAccount ?? null;
      const dynamicSource = String(mapping.dynamicSource || '').toUpperCase().trim();

      if (mapping.isDynamic && ['CUSTOMER_LEDGER', 'CUSTOMER', 'DEBTOR', 'CUSTOMER_OR_CASH', 'CASH_OR_CUSTOMER'].includes(dynamicSource)) {
        if (isCashInvoice) {
          account = await this.dataSource.getRepository(ChartOfAccount).findOne({
            where: [
              { account_type: 'CASH', allow_posting: true, is_active: true } as any,
              { name: 'Cash-in-Hand', allow_posting: true, is_active: true } as any,
            ],
            order: { id: 'ASC' },
          });
        } else {
          account = customerLedger;
        }
      }

      if (!account) continue;

      let amount = 0;
      if (mapping.fixedAmount != null) {
        amount = Number(mapping.fixedAmount);
      } else if (mapping.sourceField) {
        amount = Number(context[mapping.sourceField] ?? 0);
      } else if (mapping.isDynamic && mapping.dynamicSource) {
        amount = Number(context[mapping.dynamicSource] ?? 0);
      }
      if (mapping.amountModifier) {
        const modifier = String(mapping.amountModifier).toUpperCase().trim();
        if (modifier === 'NEGATIVE') amount *= -1;
        else if (modifier === 'ABS') amount = Math.abs(amount);
        else if (modifier === 'ROUND') amount = Math.round((amount + Number.EPSILON) * 100) / 100;
        else if (modifier === 'PERCENTAGE') amount = (amount / 100) * Number(context.amount ?? 0);
      }

      amount = Math.round((amount + Number.EPSILON) * 100) / 100;
      if (amount <= 0) continue;
      accountingPreview.push({
        entry_type: mapping.entryType,
        account_id: account.id,
        account_code: account.code,
        account_name: account.name,
        account: `${account.code} - ${account.name}`,
        amount,
        particulars: mapping.description || account.description || account.name,
        description: mapping.description || account.description || account.name,
      });
    }

    // Mapping configuration may omit CUSTOMER_LEDGER entirely. Preserve the
    // customer-side debit in the preview, using the actual mapped ledger when
    // available, otherwise the deterministic ledger identity that posting will
    // provision. Do not duplicate a customer debit already emitted by a mapping.
    if (!isCashInvoice) {
      const hasCustomerDebit = accountingPreview.some((line) =>
        line.entry_type === 'DEBIT' &&
        (Number(line.account_id) === Number(customerLedger?.id) ||
          line.ledger_role === 'CUSTOMER_LEDGER'),
      );

      if (!hasCustomerDebit) {
        const accountCode = customerLedger?.code || predictedCustomerLedger?.code;
        const accountName = customerLedger?.name || predictedCustomerLedger?.name;
        if (accountCode && accountName) {
          accountingPreview.unshift({
            entry_type: 'DEBIT',
            account_id: customerLedger?.id ?? null,
            account_code: accountCode,
            account_name: accountName,
            account: `${accountCode} - ${accountName}`,
            amount: customerLedgerAmount,
            particulars: `Receivable from ${invoice.customer_name || accountName}`,
            description: `Receivable from ${invoice.customer_name || accountName}`,
            ledger_role: 'CUSTOMER_LEDGER',
            ledger_source: customerLedger ? 'EXISTING' : 'PREDICTED',
            is_predicted: !customerLedger,
          });
        }
      }
    }

    const narration = context.narration || context.description || `Sales Invoice - ${invoice.invoice_no}`;

    // if (cogsAmount > 0) {
    //   accountingPreview.push(
    //     {
    //       entry_type: 'DEBIT',
    //       account: 'Cost of Goods Sold',
    //       amount: cogsAmount,
    //       description: 'COGS',
    //     },
    //     {
    //       entry_type: 'CREDIT',
    //       account: 'Stock-in-Hand',
    //       amount: cogsAmount,
    //       description: 'Inventory reduction',
    //     },
    //   );
    // }

    // Calculate totals using only the remaining accounting preview entries.
    // COGS and Stock-in-Hand are excluded.
    const totalDebit = accountingPreview
      .filter((line) => line.entry_type === 'DEBIT')
      .reduce((sum, line) => sum + Number(line.amount || 0), 0);

    const totalCredit = accountingPreview
      .filter((line) => line.entry_type === 'CREDIT')
      .reduce((sum, line) => sum + Number(line.amount || 0), 0);

    return {
      invoice: {
        invoice_id: invoice.invoice_id,
        invoice_no: invoice.invoice_no,
        invoice_date: invoice.invoice_date,
        customer_name: invoice.customer_name,
        client_id: invoice.client_id,
        company_key: invoice.company_key,
        currency_code: localCurrency,
        local_currency: localCurrency,
        total_amount: totalAmount,
        net_amount: netAmount,
        tax_amount: taxAmount,
        discount_amount: discountAmount,
        customer_ledger_amount: customerLedgerAmount,
        // cogs_amount: cogsAmount,
        invoice_type: invoice.invoice_type,
        posting_status:
          invoice.accounting_posted === 1 ? 'POSTED' : 'PENDING',
      },
      narration,
      accountingPreview,
      totals: {
        totalDebit,
        totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 1,
      },
    };
  }

  // ==================== PRIVATE HELPERS ====================

  private buildPostingContext(
    invoice: SalesInvoice,
    lines: ObjectLiteral[],
    discountAmount: number,
    localCurrency: string,
  ): PostingContext {
    this.logger.debug(
      `Structuring analytical accounting map layout context for Invoice ID: ${invoice.salesInvId}`,
    );

    const totalAmount = Number(invoice.finalTotal ?? 0);
    const netAmount = Number(invoice.finalAmount ?? 0);
    const taxAmount = Number(invoice.taxAmount ?? 0);
    const discount = Number(discountAmount ?? 0);

    // Sales Revenue must be the gross pre-discount subtotal (total_amount + discount),
    // NOT net_amount — net_amount already includes tax, and crediting Revenue with a
    // tax-inclusive figure unbalances the journal whenever tax > 0.
    const revenueAmount = totalAmount + discount;
    const customerLedgerAmount = totalAmount + taxAmount;
    // const cogsAmount = totalAmount > 0 ? totalAmount : 0;

    return {
      reference_id: Number(invoice.salesInvId),
      reference_no: invoice.salesInvNo || '',
      reference_type: 'SALES_INVOICE',
      invoice_number: invoice.salesInvNo,
      invoice_type: (invoice as any).invType,

      invoice_date: invoice.invoiceDate
        ? new Date(invoice.invoiceDate)
        : new Date(),
      due_date:
        (invoice as any).due_date || (invoice as any).dueDate
          ? new Date((invoice as any).due_date || (invoice as any).dueDate)
          : new Date(),
      client_id: Number(invoice.clientId),
      company_key:
        invoice.companyKey != null ? String(invoice.companyKey) : undefined,

      grand_total: customerLedgerAmount,
      invoice_amount: customerLedgerAmount,

      company_id: Number(invoice.companyKey || 0),
      branch_id: invoice.warehouseId
        ? Number(invoice.warehouseId)
        : undefined,
      customer_id: Number(invoice.clientId),

      amount: customerLedgerAmount,
      total_amount: totalAmount,
      net_amount: netAmount,
      tax_amount: taxAmount,
      discount_amount: discount,
      revenue_amount: revenueAmount,
      customer_ledger_amount: customerLedgerAmount,
      // cogs_amount: cogsAmount,

      debit_account_id: undefined,

      fiscal_period_id: undefined,
      currency: localCurrency,
      exchange_rate: 1.0,

      description: `Sales Invoice - ${invoice.salesInvNo}`,
      narration: `Sales Invoice - ${invoice.salesInvNo}`,

      invoice_lines:
        lines.length > 0
          ? lines.map((line) => ({
              line_id: line.id || line.sales_inv_detail_id,
              item_id: line.item_id || line.product_id,
              quantity: Number(line.qty || line.quantity || 0),
              unit_price: Number(line.rate || line.unit_price || 0),
              gross_amount: Number(line.amount || line.gross_amount || 0),
              tax_amount: Number(line.tax_amount || 0),
              net_amount: Number(line.net_amount || line.final_amount || 0),
              department_id: line.department_id || invoice.departmentId,
            }))
          : [],
    } as PostingContext;
  }

  private validateInvoice(
    invoice: SalesInvoice,
    lines: ObjectLiteral[],
  ): void {
    if (invoice.accountingPosted === 1) {
      throw new ConflictException(
        `Data State Guard Conflict: Invoice context matching ID ${invoice.salesInvId} is already marked synced.`,
      );
    }

    const totalAmount = Number(invoice.finalTotal ?? 0);
    if (totalAmount <= 0) {
      throw new BadRequestException(
        `Financial Valuation Domain Fault: Invoice ${invoice.salesInvId} final_total is ${totalAmount} — must exceed zero to post.`,
      );
    }
  }

  private calculateCogs(lines: ObjectLiteral[]): number {
    if (!lines?.length) return 0;

    return lines.reduce((sum, line) => {
      const qty = Number(line.qty ?? line.quantity ?? 0);
      const cost = Number(line.cost_price ?? 0);
      return sum + qty * cost;
    }, 0);
  }
}