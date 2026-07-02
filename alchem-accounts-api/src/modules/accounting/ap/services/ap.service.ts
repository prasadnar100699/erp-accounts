// src/modules/accounting/ap/services/ap.service.ts

import { BadRequestException, Injectable, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { CurrenciesService } from '../../currency/services/currencies.service';
import { Supplier } from '../../integration/entities/supplier.entity';
import { ApPayment } from '../../entities/ap-payment.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import { BankConfigurationService } from '../../bank/services/bank-configuration.service';
import { PostingService } from '../../voucher/services/posting.service';

export interface SupplierPaymentResponse {
  id: number;
  ref: string;
  date: string | null;
  supplier_name: string;
  bank_name: string;
  payment_mode: string;
  amount: number;
  currency: string;
  invoices_count: number;
  status: string;
  payment_status: string | null;
  created_at: string | null;
  slip_path: boolean;
  supplier_category: string;
  ledger_account_id: number | null;
}

export interface SupplierResponse {
  id: string;
  name: string;
  contact: string;
  currency: string;
  outstanding: number;
  open_bills: number;
  last_activity: string | null;
  supplier_category: 'Domestic' | 'International';
}

export interface SupplierDetailResponse {
  id: string;
  name: string;
  contact: string;
  currency: string;
  supplier_code: string;
  address: string | null;
  tax_number: string | null;
  credit_days: number;
  credit_limit: number;
  category: 'DOMESTIC' | 'INTERNATIONAL';
  supplier_category: 'DOMESTIC' | 'INTERNATIONAL';
}

export interface InvoiceDetail {
  id: string;
  invoice_number: string;
  invoice_date: string;
  supplier_key: string;
  status: string;
  total_amount: number;
  tax_amount: number;
  other_charges: number;
  round_off: number;
  pending_by: string;
  linked_document: boolean;
  shipment_status: string | null;
  payment_approval_status: string | null;
  rejection_timestamp: string | null;
  rejection_reason: string | null;
  payment_status: string;
  bank_name: string;
  bank_key: number | null;
  ledger_account_id: number | null;
  ledger_name: string | null;
  ledger_code: string | null;
  bank_mapping_exists: boolean;
  slip_template_exists: boolean;
  ap_ready: boolean;
  configuration_errors: string[];
}

export interface SupplierWithInvoicesResponse {
  supplier: SupplierDetailResponse;
  invoices: InvoiceDetail[];
}

@Injectable()
export class ApService {
  private readonly logger = new Logger(ApService.name);

  constructor(
    @InjectDataSource()
    private readonly defaultDataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly purchaseDataSource: DataSource,
    @InjectDataSource('users')
    private readonly userDataSource: DataSource,
    private readonly currenciesService: CurrenciesService,
    private readonly bankConfigurationService: BankConfigurationService,
    private readonly postingService: PostingService,
  ) {}

  async getSupplierPayments(fiscalPeriodId?: number): Promise<SupplierPaymentResponse[]> {
    this.logger.log('Loading supplier payments...');

    try {
      const paymentRepository = this.defaultDataSource.getRepository(ApPayment);
      const paymentsQuery = paymentRepository.createQueryBuilder('payment');

      if (typeof fiscalPeriodId === 'number') {
        paymentsQuery.where('payment.fiscal_period_id = :fiscalPeriodId', { fiscalPeriodId });
      }

      const payments = await paymentsQuery.orderBy('payment.created_at', 'DESC').getMany();

      this.logger.log('Payments loaded');

      const supplierKeys = Array.from(
        new Set(
          payments
            .map((payment) => payment.supplier_key)
            .filter((supplierKey): supplierKey is number => supplierKey != null),
        ),
      );

      const ledgerAccountIds = Array.from(
        new Set(
          payments
            .map((payment) => payment.ledger_account_id)
            .filter((ledgerId): ledgerId is number => ledgerId != null),
        ),
      );

      const bankIds = Array.from(
        new Set(
          payments
            .map((payment) => payment.bank_id)
            .filter((bankId): bankId is number => bankId != null),
        ),
      );

      const supplierPromise = supplierKeys.length
        ? this.purchaseDataSource
            .getRepository(Supplier)
            .createQueryBuilder('supplier')
            .select([
              'supplier.supplier_key',
              'supplier.supplier_name',
              'supplier.supplier_category',
            ])
            .where('supplier.is_delete = 0')
            .andWhere('supplier.active_status = 1')
            .andWhere('supplier.supplier_key IN (:...supplierKeys)', { supplierKeys })
            .getMany()
        : Promise.resolve([] as Supplier[]);

      const ledgerPromise = ledgerAccountIds.length
        ? this.defaultDataSource.getRepository(ChartOfAccount).findBy({
            id: In(ledgerAccountIds),
          })
        : Promise.resolve([] as ChartOfAccount[]);

      const bankPromise = bankIds.length
        ? this.userDataSource.manager.query(
            `SELECT bank_key, bank_name FROM bank_master WHERE bank_key IN (${bankIds.map(() => '?').join(',')})`,
            bankIds,
          )
        : Promise.resolve([] as Array<{ bank_key: number; bank_name: string }>);

      const [suppliers, ledgers, banks] = await Promise.all([
        supplierPromise,
        ledgerPromise,
        bankPromise,
      ]);

      this.logger.log('Loaded suppliers');
      this.logger.log('Loaded ledgers');
      this.logger.log('Loaded banks');

      const supplierMap = new Map<number, { name: string; category: string }>();
      for (const supplier of suppliers) {
        supplierMap.set(supplier.supplier_key, {
          name: supplier.supplier_name,
          category: supplier.supplier_category || 'DOMESTIC',
        });
      }

      const ledgerMap = new Map<number, string>();
      for (const ledger of ledgers) {
        ledgerMap.set(ledger.id, `${ledger.name} (${ledger.code})`);
      }

      const bankMap = new Map<number, string>();
      for (const bankRow of banks) {
        bankMap.set(Number(bankRow.bank_key), bankRow.bank_name);
      }

      const result: SupplierPaymentResponse[] = payments.map((payment) => {
        const invoiceNumber = payment.invoice_number || `PV-${String(payment.id).padStart(6, '0')}`;
        const supplierName = payment.supplier_key != null
          ? supplierMap.get(payment.supplier_key)?.name ?? 'Unknown Supplier'
          : 'Unknown Supplier';
        const supplierCategoryRaw = payment.supplier_key != null
          ? supplierMap.get(payment.supplier_key)?.category
          : undefined;

        const supplierCategory = supplierCategoryRaw &&
          ['INTERNATIONAL', 'FOREIGN', 'IMPORT'].includes(String(supplierCategoryRaw).toUpperCase())
          ? 'INTERNATIONAL'
          : 'DOMESTIC';

        let accountDisplay = '—';
        if (payment.ledger_account_id != null && ledgerMap.has(payment.ledger_account_id)) {
          accountDisplay = ledgerMap.get(payment.ledger_account_id)!;
        } else if (payment.bank_id != null && bankMap.has(payment.bank_id)) {
          accountDisplay = bankMap.get(payment.bank_id)!;
        }

        return {
          id: payment.id,
          ref: invoiceNumber,
          date: payment.created_at ? payment.created_at.toISOString() : null,
          supplier_name: supplierName,
          bank_name: accountDisplay,
          payment_mode: payment.payment_mode || '—',
          amount: Number(payment.amount_need_to_pay ?? 0),
          currency: payment.currency || 'INR',
          invoices_count: 1,
          status: payment.payment_status ? payment.payment_status.toLowerCase() : 'unknown',
          payment_status: payment.payment_status,
          created_at: payment.created_at ? payment.created_at.toISOString() : null,
          slip_path: Boolean(payment.slip_path),
          supplier_category: supplierCategory,
          ledger_account_id: payment.ledger_account_id ?? null,
        };
      });

      this.logger.log(`Returning ${result.length} supplier payments`);
      return result;
    } catch (error) {
      this.logger.error('Failed to load supplier payments', error);
      throw new InternalServerErrorException('Failed to load supplier payments');
    }
  }

  async getSuppliers(): Promise<SupplierResponse[]> {
    // 3. Leverage your working connection!
    const currencyMap: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();
    
    for (const curr of currencies) {
      // Your CurrenciesService maps it as currency_key and currency_code
      currencyMap[String(curr.currency_key)] = curr.currency_code;
    }

    // 4. Proceed safely with your Supplier Summary Query
    const summaryQuery = `
      SELECT
        supplier_key,
        COUNT(*) AS open_bills,
        COALESCE(SUM(amount_need_to_pay), 0) AS outstanding
      FROM payment_waiting_list
      WHERE
        supplier_key IS NOT NULL
        AND (deleted = b'0' OR deleted IS NULL)
        AND status = 'APPROVED'
      GROUP BY supplier_key
      HAVING SUM(amount_need_to_pay) > 0 OR COUNT(*) > 0
    `;

    const summaryResult = await this.purchaseDataSource.manager.query(summaryQuery);

    // 3. Convert Summary Map & Collect Supplier Keys
    const supplierSummaryMap = new Map<number, { open_bills: number; outstanding: number }>();
    const activeSupplierKeys: number[] = [];

    for (const row of summaryResult) {
      if (row.supplier_key === null || row.supplier_key === undefined) continue;
      
      const supplierKey = Number(row.supplier_key);
      activeSupplierKeys.push(supplierKey);

      supplierSummaryMap.set(supplierKey, {
        open_bills: Number(row.open_bills || 0),
        outstanding: Number(row.outstanding || 0),
      });
    }

    if (activeSupplierKeys.length === 0) {
      return []; 
    }

    // 4. Fetch Only Relevant Suppliers via TypeORM Repository
    const suppliers = await this.purchaseDataSource.getRepository(Supplier).find({
      where: {
        is_delete: 0,
        active_status: 1,
        supplier_key: In(activeSupplierKeys),
      },
    });

    // 5. Build & Map response models
    return suppliers.map((supplier) => {
      const supplierKey = supplier.supplier_key;
      const summary = supplierSummaryMap.get(supplierKey) || { outstanding: 0, open_bills: 0 };
      const currencyDisplay = currencyMap[String(supplier.supplier_currency)] || 'N/A';

      const rawCategory = supplier.supplier_category || 'Domestic';
      const displayCategory = ['international', 'foreign', 'import'].includes(rawCategory.toLowerCase())
        ? 'International'
        : 'Domestic';

      return {
        id: String(supplierKey),
        name: supplier.supplier_name,
        contact: supplier.supplier_address || 'N/A',
        currency: currencyDisplay,
        outstanding: summary.outstanding,
        open_bills: summary.open_bills,
        last_activity: (supplier as any).updated_dt ? new Date((supplier as any).updated_dt).toISOString() : null,
        supplier_category: displayCategory as 'Domestic' | 'International',
      };
    });
  }

  async getSupplierDetail(supplierId: number): Promise<SupplierWithInvoicesResponse> {
    // 1. Resolve currencies via your working service layer
    const currencyMap: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();
    for (const curr of currencies) {
      currencyMap[String(curr.currency_key)] = curr.currency_code;
    }

    // 2. Fetch Supplier Core Info
    const supplier = await this.purchaseDataSource.getRepository(Supplier).findOne({
      where: {
        supplier_key: supplierId,
        is_delete: 0,
        active_status: 1,
      },
    });

    if (!supplier) {
      throw new Error('Supplier not found');
    }

    const currencyDisplay = currencyMap[String(supplier.supplier_currency)] || 'N/A';
    const rawCategory = supplier.supplier_category || 'Domestic';
    const displayCategory = ['international', 'foreign', 'import'].includes(rawCategory.toLowerCase())
      ? 'INTERNATIONAL'
      : 'DOMESTIC';

    const supplierDetail: SupplierDetailResponse = {
      id: String(supplier.supplier_key),
      name: supplier.supplier_name,
      contact: supplier.supplier_address || 'N/A',
      currency: currencyDisplay,
      supplier_code: (supplier as any).supplier_code || '',
      address: supplier.supplier_address || null,
      tax_number: (supplier as any).tax_number || null,
      credit_days: Number((supplier as any).credit_days || 0),
      credit_limit: Number((supplier as any).credit_limit || 0),
      category: displayCategory as 'DOMESTIC' | 'INTERNATIONAL',
      supplier_category: displayCategory as 'DOMESTIC' | 'INTERNATIONAL',
    };

    // 3. Fetch Active Invoices with direct Bank Details
    const invoiceQuery = `
      SELECT pwl.*
      FROM payment_waiting_list pwl
      WHERE pwl.supplier_key = ?
        AND (pwl.deleted = b'0' OR pwl.deleted IS NULL)
        AND pwl.status = 'APPROVED'
    `;

    const rows = await this.purchaseDataSource.manager.query(invoiceQuery, [supplierId]);
    const invoices: InvoiceDetail[] = [];

    for (const row of rows) {
      const bankKey = row.bank_key != null ? Number(row.bank_key) : null;
      const config = bankKey
        ? await this.bankConfigurationService.getBankConfiguration(bankKey)
        : null;

      const bankName = config?.bankName || 'N/A';

      invoices.push({
        id: String(row.payment_waiting_id),
        invoice_number: row.invoice_number,
        invoice_date: row.invoice_date,
        supplier_key: String(row.supplier_key),
        status: String(row.status || ''),
        total_amount: Number(row.amount_need_to_pay || 0),
        tax_amount: Number(row.credit_amount || 0),
        other_charges: Number(row.partial_paid_amount || 0),
        round_off: 0.0,
        pending_by: row.remark || 'N/A',
        linked_document: false,
        shipment_status: null,
        payment_approval_status: null,
        rejection_timestamp: null,
        rejection_reason: null,
        payment_status: row.payment_status || 'READY_FOR_PAYMENT',

        bank_name: bankName,
        bank_key: bankKey,

        ledger_account_id: config?.ledgerAccountId ?? null,
        ledger_name: config?.ledgerName ?? null,
        ledger_code: config?.ledgerCode ?? null,
        bank_mapping_exists: config?.hasLedgerMapping ?? false,
        slip_template_exists: config?.hasSlipTemplate ?? false,
        ap_ready: config?.apReady ?? false,
        configuration_errors: config?.configurationErrors ?? [
          'Company bank not configured',
          'Bank ledger mapping missing',
          'Bank slip template missing',
        ],
      });
    }

    return {
      supplier: supplierDetail,
      invoices: invoices,
    };
  }

  async createVoucher(dto: any, currentUser: any) {
    console.log('\n================ CREATE VOUCHER =================');
    console.log('Received DTO:', JSON.stringify(dto, null, 2));
    console.log('Current User:', currentUser);

    try {
      // Step 1
      console.log('\n[STEP 1] Fetching invoice...');
      console.log('waitingId:', dto.waitingId);
      console.log('waiting_id:', dto.waiting_id);

      const waitingId = dto.waitingId ?? dto.waiting_id;

      console.log('Resolved Waiting ID:', waitingId);

      const invoice = await this.purchaseDataSource.manager.query(
        `
        SELECT *
        FROM payment_waiting_list
        WHERE payment_waiting_id = ?
        LIMIT 1
        `,
        [waitingId],
      );

      console.log('Invoice Query Result:', invoice);

      const invoiceRow =
        Array.isArray(invoice) && invoice.length > 0 ? invoice[0] : null;

      if (!invoiceRow) {
        console.error('[ERROR] Invoice not found.');
        throw new NotFoundException('Invoice not found');
      }

      console.log('Invoice Row:', invoiceRow);

      // Step 2
      console.log('\n[STEP 2] Checking bank assignment...');
      console.log('Bank Key:', invoiceRow.bank_key);

      if (!invoiceRow.bank_key) {
        console.error('[ERROR] No bank assigned to invoice.');
        throw new BadRequestException(
          'No bank assigned to invoice',
        );
      }

      // Step 3
      console.log('\n[STEP 3] Loading bank configuration...');

      const config =
        await this.bankConfigurationService.getBankConfiguration(
          invoiceRow.bank_key,
        );

      console.log('Bank Configuration:', JSON.stringify(config, null, 2));

      // Step 4
      console.log('\n[STEP 4] Validating configuration...');

      if (!config) {
        console.error('[ERROR] Bank configuration not found.');
        throw new BadRequestException('Bank configuration not found');
      }

      if (!config.hasLedgerMapping) {
        console.error('[ERROR] Bank ledger mapping missing.');
        throw new BadRequestException(
          'Bank ledger mapping missing',
        );
      }

      if (!config.hasSlipTemplate) {
        console.error('[ERROR] Bank slip template missing.');
        throw new BadRequestException(
          'Bank slip template missing',
        );
      }

      console.log('Configuration validation passed.');

      // Step 5
      console.log('\n[STEP 5] Creating payment voucher...');
      console.log('isInternational:', dto.isInternational);

      if (dto.isInternational) {
        console.log('Calling createInternationalPayment()');

        const result =
          await this.postingService.createInternationalPayment(
            invoiceRow,
            config,
            dto,
            currentUser,
          );

        console.log('International Payment Result:', result);
        return result;
      }

      console.log('Calling createDomesticPayment()');

      const result =
        await this.postingService.createDomesticPayment(
          invoiceRow,
          config,
          dto,
          currentUser,
        );

      console.log('Domestic Payment Result:', result);
      return result;

    } catch (error) {
      console.error('\n================ CREATE VOUCHER ERROR =================');
      console.error(error);
      console.error('Stack:', error.stack);
      throw error;
    }
  }
}