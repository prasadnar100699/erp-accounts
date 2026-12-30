// src/modules/accounting/ap/services/ap.service.ts

import { BadRequestException, Injectable, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { CurrenciesService } from '../../currency/services/currencies.service';
import { Supplier } from '../../integration/entities/supplier.entity';
import { ApPayment } from '../../entities/ap-payment.entity';
import { ApInvoiceState } from '../../entities/ap-invoice-state.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import { BankConfigurationService } from '../../bank/services/bank-configuration.service';
import { PostingService } from '../../voucher/services/posting.service';
import { SupplierPaymentService } from './supplier-payment.service';
import { ApPaymentRepository } from '../repositories/ap-payment.repository';
import { ApPaymentWorkflowRepository } from '../repositories/ap-payment-workflow.repository';
import { ApAuditRepository } from '../repositories/ap-audit.repository';
import { CoaRepository } from '../../coa/repositories/coa.repository';
import { BankSlipGeneratorService } from '../../bank-slip/services/bank-slip-generator.service';
import { BankSlipService } from './bank-slip.service';
import { CompletePaymentDto } from '../dto/complete-payment.dto';
import { PaymentWaitingRepository } from '../repositories/payment-waiting.repository';
import { PurchaseRepository } from '../repositories/purchase.repository';
import { CompanyService } from '../../company/company.service';
import { ApFxRateService } from './ap-fx-rate.service';


/** payment_status values that accounts itself writes once a voucher exists. */
const NON_PAYABLE_STATUSES = [
  'PAYMENT_CREATED',
  'BANK_SLIP_CREATED',
  'BANK_SLIP_GENERATED',
  'OVP_SENT',
  'IN_PROCESS',
  'PAID',
];

export interface SupplierPaymentResponse {
  id: number;
  source_payment_waiting_id: number | null;
  purchase?: unknown;
  ref: string;
  date: string | null;
  supplier_name: string;
  bank_name: string;
  payment_mode: string;
  amount: number;
  currency: string;
  /** Same as `amount` — the amount in the invoice/payment currency. Included
   *  explicitly alongside `local_amount` so consumers don't have to guess
   *  which currency `amount` is expressed in. */
  foreign_amount: number;
  /** FX rate used to convert `foreign_amount` (invoice currency) into
   *  `local_amount` (company local currency). Null when unresolved. */
  exchange_rate: number | null;
  payment_fx_rate?: number | null;
  invoice_fx_rate?: number | null;
  /** Company's local/base currency (e.g. BIF). */
  local_currency: string;
  /** `foreign_amount` converted to `local_currency` using `exchange_rate`.
   *  Null when no rate could be resolved for this invoice. */
  local_amount: number | null;
  hasSlip: boolean;
  slipUrl: string | null;
  invoices_count: number;
  status: string;
  payment_status: string | null;
  updated_at: string | null;
  created_at: string | null;
  created_by: number | null;
  created_by_name: string | null;
  slip_generated_by: number | null;
  slip_generated_by_name: string | null;
  slip_generated_at: string | null;
  rejection_type: string | null;
  rejection_reason: string | null;
  rejected_by: number | null;
  rejected_by_name: string | null;
  rejected_at: string | null;
  slip_path: boolean;
  supplier_category: string;
  ledger_account_id: number | null;
  // ── Bank / OVP workflow state ──
  bank_status: string;
  ovp_sent: boolean;
  ovp_sent_date: string | null;
  ovp_reference_no: string | null;
}

export interface SupplierAgingResponse {
  supplier_key: string;
  supplier_name: string;
  currency: string;
  aging: {
    '0-30': number;
    '31-60': number;
    '61-90': number;
    '91+': number;
  };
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
    private readonly supplierPaymentService: SupplierPaymentService,

    private readonly apPaymentRepository: ApPaymentRepository,
    private readonly apPaymentWorkflowRepository: ApPaymentWorkflowRepository,
    private readonly coaRepository: CoaRepository,
    private readonly apAuditRepository: ApAuditRepository,
    private readonly bankSlipGeneratorService: BankSlipGeneratorService,
    private readonly bankSlipService: BankSlipService,
    private readonly paymentWaitingRepository: PaymentWaitingRepository,
    private readonly purchaseRepository: PurchaseRepository,
    private readonly companyService: CompanyService,
    private readonly apFxRateService: ApFxRateService,
  ) {}

  /**
   * Resolves the company's local/base currency (e.g. BIF), matching the
   * fallback pattern used in SupplierPaymentService.resolveLocalCurrency().
   */
  private async resolveLocalCurrency(): Promise<string> {
    try {
      const profile = await this.companyService.getCompanyProfile();
      const code = profile?.default_currency;
      if (code && String(code).trim()) {
        return String(code).trim().toUpperCase();
      }
    } catch (e) {
      this.logger.warn('Could not load company default_currency', e as any);
    }
    return 'BIF';
  }

  /**
 * Drop-in replacement for ApService.getSupplierPayments()
 *
 * FX priority:
 *   1. ap_payments.currency / payment_fx_rate / local_currency / local_amount
 *      (locked at voucher create)
 *   2. ap_invoice_state.payment_fx_rate
 *   3. ap_invoice_state.invoice_fx_rate / exchange_rate
 */

  async getSupplierPayments(
    fiscalPeriodId?: number,
    fromDate?: string,
    toDate?: string,
  ): Promise<SupplierPaymentResponse[]> {
    this.logger.log('Loading supplier payments...');

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('fromDate must not be after toDate.');
    }

    try {
      const paymentRepository = this.defaultDataSource.getRepository(ApPayment);
      const paymentsQuery = paymentRepository.createQueryBuilder('payment');

      if (typeof fiscalPeriodId === 'number') {
        paymentsQuery.where('payment.fiscal_period_id = :fiscalPeriodId', { fiscalPeriodId });
      }
      if (fromDate) {
        paymentsQuery.andWhere(
          'DATE(payment.updated_at) >= DATE(:fromDate)',
          { fromDate },
        );
      }
      if (toDate) {
        paymentsQuery.andWhere(
          'DATE(payment.updated_at) <= DATE(:toDate)',
          { toDate },
        );
      }

      const payments = await paymentsQuery.orderBy('payment.updated_at', 'DESC').getMany();

      this.logger.log('Payments loaded');

      const paymentIds = payments.map((payment) => payment.id);

      // Resolve both voucher creators and slip generators by user_key.
      const creatorIds = Array.from(
        new Set(
          payments
            .flatMap((payment) => [payment.created_by, payment.slip_generated_by])
            .filter((value): value is number => value != null)
            .map(Number),
        ),
      );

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

      // ap_invoice_state used as fallback when payment row has no FX snapshot
      // (legacy rows before currency/payment_fx_rate columns existed).
      const waitingIds = Array.from(
        new Set(
          payments
            .map((payment) => payment.source_payment_waiting_id)
            .filter((waitingId): waitingId is number => waitingId != null),
        ),
      );

      const creatorPromise = creatorIds.length
        ? this.userDataSource.manager.query(
            `SELECT user_key, first_name, middle_name, last_name, username
             FROM users
             WHERE user_key IN (${creatorIds.map(() => '?').join(',')})`,
            creatorIds,
          )
        : Promise.resolve([] as any[]);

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

      const invoiceStatePromise = waitingIds.length
        ? this.defaultDataSource.getRepository(ApInvoiceState).find({
            where: { source_invoice_id: In(waitingIds) },
          })
        : Promise.resolve([] as ApInvoiceState[]);

      const workflowPromise = this.apPaymentWorkflowRepository.findByPaymentIds(paymentIds);

      const [
        creatorRows,
        suppliers,
        ledgers,
        banks,
        invoiceStates,
        workflowMap,
        localCurrency,
      ] = await Promise.all([
        creatorPromise,
        supplierPromise,
        ledgerPromise,
        bankPromise,
        invoiceStatePromise,
        workflowPromise,
        this.resolveLocalCurrency(),
      ]);

      this.logger.log('Loaded creators, suppliers, ledgers, banks, FX states, and workflows');

      const creatorMap = new Map<number, string>();
      for (const user of creatorRows) {
        const fullName = [user.first_name, user.middle_name, user.last_name]
          .filter(Boolean)
          .join(' ')
          .trim();
        creatorMap.set(
          Number(user.user_key),
          fullName || user.username || `User #${user.user_key}`,
        );
      }

      const rejectedByIds = Array.from(
        new Set(
          Array.from(workflowMap.values())
            .map((workflow) => workflow.rejected_by ?? workflow.bank_rejected_by)
            .filter((userId): userId is number => userId != null)
            .map(Number),
        ),
      );
      if (rejectedByIds.length) {
        const rejectedByRows = await this.userDataSource.manager.query(
          `SELECT user_key, first_name, middle_name, last_name, username
           FROM users
           WHERE user_key IN (${rejectedByIds.map(() => '?').join(',')})`,
          rejectedByIds,
        );
        for (const user of rejectedByRows) {
          const fullName = [user.first_name, user.middle_name, user.last_name]
            .filter(Boolean)
            .join(' ')
            .trim();
          creatorMap.set(
            Number(user.user_key),
            fullName || user.username || `User #${user.user_key}`,
          );
        }
      }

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

      const invoiceStateMap = new Map<number, ApInvoiceState>();
      for (const state of invoiceStates) {
        invoiceStateMap.set(state.source_invoice_id, state);
      }

      const result: SupplierPaymentResponse[] = payments.map((payment) => {
        const invoiceNumber =
          payment.invoice_number || `PV-${String(payment.id).padStart(6, '0')}`;
        const supplierName =
          payment.supplier_key != null
            ? supplierMap.get(payment.supplier_key)?.name ?? 'Unknown Supplier'
            : 'Unknown Supplier';
        const supplierCategoryRaw =
          payment.supplier_key != null
            ? supplierMap.get(payment.supplier_key)?.category
            : undefined;

        const supplierCategory =
          supplierCategoryRaw &&
          ['INTERNATIONAL', 'FOREIGN', 'IMPORT'].includes(
            String(supplierCategoryRaw).toUpperCase(),
          )
            ? 'INTERNATIONAL'
            : 'DOMESTIC';

        let accountDisplay = '—';
        if (payment.ledger_account_id != null && ledgerMap.has(payment.ledger_account_id)) {
          accountDisplay = ledgerMap.get(payment.ledger_account_id)!;
        } else if (payment.bank_id != null && bankMap.has(payment.bank_id)) {
          accountDisplay = bankMap.get(payment.bank_id)!;
        }

        const invoiceState =
          payment.source_payment_waiting_id != null
            ? invoiceStateMap.get(payment.source_payment_waiting_id)
            : undefined;

        const wf = workflowMap.get(payment.id);

        const foreignAmount = Number(
          payment.amount_need_to_pay ?? payment.total_amount ?? 0,
        );

        // ── FX: prefer snapshot locked on ap_payments at voucher create ──
        const paymentAny = payment as any;

        const paymentCurrency = (
          paymentAny.currency ||
          invoiceState?.currency_code ||
          localCurrency
        )
          .toString()
          .trim()
          .toUpperCase();

        const paymentLocalCurrency = (
          paymentAny.local_currency || localCurrency
        )
          .toString()
          .trim()
          .toUpperCase();

        let fxRate: number | null = null;
        if (paymentCurrency === paymentLocalCurrency) {
          fxRate = 1;
        } else if (paymentAny.payment_fx_rate != null && Number(paymentAny.payment_fx_rate) > 0) {
          fxRate = Number(paymentAny.payment_fx_rate);
        } else if (
          invoiceState?.payment_fx_rate != null &&
          Number(invoiceState.payment_fx_rate) > 0
        ) {
          fxRate = Number(invoiceState.payment_fx_rate);
        } else if (
          invoiceState?.invoice_fx_rate != null &&
          Number(invoiceState.invoice_fx_rate) > 0
        ) {
          fxRate = Number(invoiceState.invoice_fx_rate);
        } else if (
          invoiceState?.exchange_rate != null &&
          Number(invoiceState.exchange_rate) > 0
        ) {
          fxRate = Number(invoiceState.exchange_rate);
        }

        const localAmount =
          paymentAny.local_amount != null && Number(paymentAny.local_amount) > 0
            ? Number(paymentAny.local_amount)
            : fxRate != null
              ? Math.round(foreignAmount * fxRate * 100) / 100
              : null;

        const invoiceFxRate =
          invoiceState?.invoice_fx_rate != null
            ? Number(invoiceState.invoice_fx_rate)
            : invoiceState?.exchange_rate != null
              ? Number(invoiceState.exchange_rate)
              : null;

        // Prefer created_at; fall back to updated_at / invoice_date when null
        const dateValue =
          payment.created_at ??
          paymentAny.updated_at ??
          payment.invoice_date ??
          null;

        // Resolved from users DB by user_key (nothing stored on ap_payments)
        const createdByName =
          payment.created_by != null
            ? creatorMap.get(Number(payment.created_by)) ?? null
            : null;

        return {
          id: payment.id,
          source_payment_waiting_id: payment.source_payment_waiting_id ?? null,
          ref: invoiceNumber,
          date: dateValue ? new Date(dateValue).toISOString() : null,
          supplier_name: supplierName,
          bank_name: accountDisplay,
          payment_mode: payment.payment_mode || '—',
          amount: foreignAmount,
          currency: paymentCurrency,
          foreign_amount: foreignAmount,
          exchange_rate: fxRate,
          payment_fx_rate: fxRate,
          invoice_fx_rate: invoiceFxRate,
          local_currency: paymentLocalCurrency,
          local_amount: localAmount,
          invoices_count: 1,
          status: payment.payment_status
            ? payment.payment_status.toLowerCase()
            : 'unknown',
          payment_status: payment.payment_status,
          updated_at: payment.updated_at
            ? new Date(payment.updated_at).toISOString()
            : null,
          created_at: dateValue ? new Date(dateValue).toISOString() : null,
          created_by: payment.created_by ?? null,
          created_by_name: createdByName,
          slip_generated_by: payment.slip_generated_by ?? null,
          slip_generated_by_name:
            payment.slip_generated_by != null
              ? creatorMap.get(Number(payment.slip_generated_by)) ?? null
              : null,
          slip_generated_at: payment.slip_generated_at
            ? new Date(payment.slip_generated_at).toISOString()
            : null,
          rejection_type: wf?.rejection_type ?? null,
          rejection_reason:
            wf?.rejection_reason ?? wf?.bank_rejection_reason ?? null,
          rejected_by: wf?.rejected_by ?? wf?.bank_rejected_by ?? null,
          rejected_by_name:
            wf?.rejected_by != null || wf?.bank_rejected_by != null
              ? creatorMap.get(Number(wf.rejected_by ?? wf.bank_rejected_by)) ?? null
              : null,
          rejected_at: wf?.rejected_at
            ? new Date(wf.rejected_at).toISOString()
            : wf?.bank_rejected_at
              ? new Date(wf.bank_rejected_at).toISOString()
              : null,
          hasSlip: true,
          slipUrl: `/api/v1/ap/payments/${payment.id}/slip`,
          slip_path: Boolean(payment.slip_path),
          supplier_category: supplierCategory,
          ledger_account_id: payment.ledger_account_id ?? null,
          bank_status: wf?.bank_status ?? 'PENDING',
          ovp_sent: Boolean(wf?.ovp_sent),
          ovp_sent_date: wf?.ovp_sent_date ?? null,
          ovp_reference_no: wf?.ovp_reference_no ?? null,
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
    const currencyMap: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();

    for (const curr of currencies) {
      currencyMap[String(curr.currency_key)] = curr.currency_code;
    }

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

    const suppliers = await this.purchaseDataSource.getRepository(Supplier).find({
      where: {
        is_delete: 0,
        active_status: 1,
        supplier_key: In(activeSupplierKeys),
      },
    });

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
        last_activity: supplier.updated_dt ? new Date(supplier.updated_dt).toISOString() : null,
        supplier_category: displayCategory as 'Domestic' | 'International',
      };
    });
  }


  /**
   * payment_waiting_list.bank_key stores bank_details.bank_details_key.
   * The bank configuration service, however, expects bank_master.bank_key.
   *
   * The UI may send either the bank-details key (legacy invoice value) or
   * the bank-master key (mapped-bank dropdown value), so resolve both forms
   * against the company's active BENEFICIARY bank details.
   */
  private async resolveInvoiceBankConfiguration(
    bankReference: number | string | null | undefined,
    companyKey: number | string | null | undefined,
  ): Promise<{ bankDetailsKey: number; bankMasterKey: number; config: any } | null> {
    if (bankReference == null || companyKey == null) {
      return null;
    }

    const requestedKey = Number(bankReference);
    const companyId = Number(companyKey);

    if (!Number.isFinite(requestedKey) || requestedKey <= 0 ||
        !Number.isFinite(companyId) || companyId <= 0) {
      return null;
    }

    const bankRows = await this.purchaseDataSource.manager.query(
      `
      SELECT
        bd.bank_details_key,
        bd.bank_key,
        bd.company_key,
        bd.account_number,
        bd.account_holder_name,
        bd.bank_branch_name,
        bd.bank_currency,
        bd.swift_code
      FROM bank_details bd
      WHERE bd.company_key = ?
        AND bd.module_name = 'BENEFICIARY'
        AND (bd.active_status = 1 OR bd.active_status IS NULL)
        AND (bd.bank_details_key = ? OR bd.bank_key = ?)
      ORDER BY
        CASE WHEN bd.bank_details_key = ? THEN 0 ELSE 1 END,
        bd.is_primary DESC,
        bd.bank_details_key ASC
      LIMIT 1
      `,
      [companyId, requestedKey, requestedKey, requestedKey],
    );

    const bankDetails = bankRows[0];
    if (!bankDetails) {
      return null;
    }

    const bankDetailsKey = Number(bankDetails.bank_details_key);
    const bankMasterKey = Number(bankDetails.bank_key);

    if (!bankDetailsKey || !bankMasterKey) {
      return null;
    }

    const config = await this.bankConfigurationService.getBankConfiguration(bankMasterKey);

    return {
      bankDetailsKey,
      bankMasterKey,
      config,
    };
  }

  async getSupplierDetail(supplierId: number): Promise<SupplierWithInvoicesResponse> {
    const currencyMap: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();
    for (const curr of currencies) {
      currencyMap[String(curr.currency_key)] = curr.currency_code;
    }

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

    // Only filter by status = APPROVED (and not soft-deleted).
    // Do NOT filter on payment_status.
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
      // payment_waiting_list.bank_key is a bank_details_key, not bank_master.bank_key.
      const bankKey = row.bank_key != null ? Number(row.bank_key) : null;
      const resolvedBank = bankKey
        ? await this.resolveInvoiceBankConfiguration(bankKey, row.company_key)
        : null;
      const config = resolvedBank?.config ?? null;

      const bankName = config?.bankName || 'N/A';

      const rawPaymentStatus = (row.payment_status ?? '').toString().trim().toUpperCase();
      const normalizedPaymentStatus =
        !rawPaymentStatus || rawPaymentStatus === 'PENDING'
          ? 'READY_FOR_PAYMENT'
          : rawPaymentStatus;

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
        payment_status: normalizedPaymentStatus,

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

  /**
   * Invoice details popup.
   *
   * FX (AP side) — uses the SAME resolver as voucher creation
   * (ApFxRateService → forex_rate_byr first), so what the popup shows is what
   * the voucher will lock:
   *   - exchange_rate / local_amount : AP rate for today (payment date)
   *   - invoice_fx_rate              : AP rate on the invoice date
   */
  async getInvoiceDetails(paymentWaitingId: number): Promise<any> {
    const waitingRows = await this.purchaseDataSource.manager.query(
      `
      SELECT
        pw.*,
        sm.supplier_name,
        sm.supplier_code,
        sm.supplier_address,
        sm.tax_number,
        sm.credit_days,
        sm.supplier_currency
      FROM payment_waiting_list pw
      LEFT JOIN supplier_master sm ON sm.supplier_key = pw.supplier_key
      WHERE pw.payment_waiting_id = ?
        AND (pw.deleted = b'0' OR pw.deleted IS NULL)
      LIMIT 1
      `,
      [paymentWaitingId],
    );

    const waiting = waitingRows[0];
    if (!waiting) {
      throw new NotFoundException(
        `Invoice ${paymentWaitingId} not found`,
      );
    }

    // Resolve the stored bank_details_key to bank_master.bank_key before
    // asking BankConfigurationService for the configuration.
    const resolvedBank = waiting.bank_key
      ? await this.resolveInvoiceBankConfiguration(waiting.bank_key, waiting.company_key)
      : null;
    const bankConfiguration = resolvedBank?.config ?? null;

    const commercialInvoices = await this.purchaseDataSource.manager.query(
      `
      SELECT commercial_invoice_key, gross_amount, tax_amount, total_amount
      FROM commercial_invoice
      WHERE invoice_number = ? AND supplier_key = ?
      LIMIT 1
      `,
      [waiting.invoice_number, waiting.supplier_key],
    );
    const commercialInvoice = commercialInvoices[0] ?? null;
    const products = commercialInvoice
      ? await this.purchaseDataSource.manager.query(
          `
          SELECT *
          FROM commercial_invoice_details
          WHERE commercial_invoice_key = ?
          `,
          [commercialInvoice.commercial_invoice_key],
        )
      : [];

    const payableAmount = Number(
      waiting.amount_need_to_pay ??
        waiting.total_amount ??
        commercialInvoice?.total_amount ??
        0,
    );
    const currencies = await this.currenciesService.getCurrencies();
    const currencyCode =
      currencies.find(
        (currency) =>
          String(currency.currency_key) === String(waiting.supplier_currency),
      )?.currency_code ?? 'N/A';

    // ── FX: AP (BYR) rate via the shared resolver ──
    const localCurrency = await this.resolveLocalCurrency();
    const hasCurrency = Boolean(currencyCode) && currencyCode !== 'N/A';

    // Rate for today (the default payment date)
    const resolvedRate = hasCurrency
      ? await this.apFxRateService.resolveApRate(
          currencyCode,
          new Date(),
          localCurrency,
        )
      : null;

    // Rate on the invoice date (what realized FX is measured against later)
    const invoiceRateResolved =
      hasCurrency && waiting.invoice_date
        ? await this.apFxRateService.resolveApRate(
            currencyCode,
            waiting.invoice_date,
            localCurrency,
          )
        : null;

    const exchangeRate = resolvedRate?.rate ?? null;
    const localAmount =
      exchangeRate != null
        ? Math.round(payableAmount * exchangeRate * 100) / 100
        : null;

    return {
      invoice: {
        id: waiting.payment_waiting_id,
        invoice_number: waiting.invoice_number,
        invoice_date: waiting.invoice_date,
        supplier_key: waiting.supplier_key,
        bank_key: waiting.bank_key,
        bank_name: bankConfiguration?.bankName ?? null,
        shipment_status: '',
        linked_document: false,
        payment_type: waiting.payment_type ?? null,
        against_type: waiting.against_type,
        license_number: waiting.license_number,
        order_for: waiting.order_for,
        payment_terms: waiting.payment_terms,
        remark: waiting.remark,
        payment_status: waiting.payment_status,
      },
      supplier: {
        name: waiting.supplier_name,
        code: waiting.supplier_code,
        address: waiting.supplier_address,
        tax_number: waiting.tax_number,
        credit_days: waiting.credit_days,
      },
      amounts: {
        gross_amount: Number(
          commercialInvoice?.gross_amount ?? waiting.total_amount ?? payableAmount,
        ),
        credit_amount: Number(waiting.credit_amount ?? waiting.tax_amount ?? commercialInvoice?.tax_amount ?? 0),
        partial_paid_amount: Number(waiting.partial_paid_amount ?? 0),
        total_amount: payableAmount,
        currency: currencyCode,
        foreign_amount: payableAmount,
        local_currency: localCurrency,
        exchange_rate: exchangeRate,
        local_amount: localAmount,
        invoice_fx_rate: invoiceRateResolved?.rate ?? null,
        invoice_fx_rate_date: invoiceRateResolved?.rate_date ?? null,
        fx_rate_date: resolvedRate?.rate_date ?? null,
        fx_rate_source: resolvedRate?.source ?? null, // LOCAL | EXACT | EARLIER
        fx_rate_column: resolvedRate?.column ?? null, // forex_rate_byr expected
      },
      products,
    };
  }

  async createVoucher(dto: any, currentUser: any) {
    this.logger.log('================ CREATE PAYMENT VOUCHER ================');
    this.logger.debug(dto);

    try {
      const waitingId = dto.waitingId ?? dto.waiting_id;
      if (!waitingId) {
        throw new BadRequestException('waiting_id is required');
      }

      const rows = await this.purchaseDataSource.manager.query(
        `SELECT * FROM payment_waiting_list WHERE payment_waiting_id = ? LIMIT 1`,
        [waitingId],
      );

      if (!rows.length) {
        throw new NotFoundException(`Payment waiting record ${waitingId} not found`);
      }

      const invoice = rows[0];

      // Approval comes from inventory (`status`); accounts has no approval flow.
      if ((invoice.status ?? '').toString().trim().toUpperCase() !== 'APPROVED') {
        throw new BadRequestException('Invoice is not approved for payment.');
      }

      // Block only statuses that accounts itself sets after a voucher exists.
      // PENDING / NULL / READY_FOR_PAYMENT all mean "no voucher yet".
      const currentPaymentStatus = (invoice.payment_status ?? '')
        .toString()
        .trim()
        .toUpperCase();

      if (NON_PAYABLE_STATUSES.includes(currentPaymentStatus)) {
        throw new BadRequestException(`Invoice is already ${invoice.payment_status}`);
      }

      // === Bank selection ===
      // payment_waiting_list.bank_key stores bank_details.bank_details_key.
      // The mapped-bank dropdown may send bank_master.bank_key instead.
      const dtoBank = dto.bankId ?? dto.bank_id;
      const requestedBankKey = dtoBank ?? invoice.bank_key;

      if (!requestedBankKey) {
        throw new BadRequestException(
          'Bank is not assigned to this invoice. Please assign a bank.',
        );
      }

      // Resolve either incoming key to the company's BENEFICIARY bank details.
      // Validate before updating the invoice so a bad selection cannot overwrite it.
      const resolvedBank = await this.resolveInvoiceBankConfiguration(
        requestedBankKey,
        invoice.company_key,
      );

      if (!resolvedBank?.config) {
        throw new BadRequestException(
          'Company bank is not configured for the selected bank.',
        );
      }

      const config = resolvedBank.config;
      const bankDetailsKey = resolvedBank.bankDetailsKey;

      if (!config.hasCompanyBank) {
        throw new BadRequestException('Company bank is not configured for the selected bank.');
      }

      if (!config.hasLedgerMapping) {
        throw new BadRequestException('Bank ledger mapping is missing.');
      }

      if (!config.hasSlipTemplate) {
        throw new BadRequestException('Bank slip template is missing.');
      }

      this.logger.log(
        `Bank Configuration Loaded :: ${config.bankName} ` +
        `(bank_details_key=${bankDetailsKey}, bank_master_key=${resolvedBank.bankMasterKey})`,
      );

      // Always persist bank_details_key because payment_waiting_list.bank_key
      // references bank_details.bank_details_key.
      if (Number(invoice.bank_key) !== bankDetailsKey) {
        await this.purchaseDataSource.manager.query(
          `UPDATE payment_waiting_list SET bank_key = ? WHERE payment_waiting_id = ?`,
          [bankDetailsKey, waitingId],
        );
        invoice.bank_key = bankDetailsKey;
        this.logger.log(`Assigned bank details ${bankDetailsKey} to invoice ${waitingId}`);
      }

      const result = dto.isInternational
        ? await this.supplierPaymentService.createInternationalPayment(
            invoice,
            config,
            dto,
            currentUser,
          )
        : await this.supplierPaymentService.createDomesticPayment(
            invoice,
            config,
            dto,
            currentUser,
          );

      return {
        success: true,
        message: 'Supplier payment voucher created successfully.',
        data: result,
      };
    } catch (error) {
      this.logger.error('Failed to create supplier payment voucher', error.stack);
      throw error;
    }
  }

/**
 * Drop-in for ApService.getSupplierPaymentDetails(paymentId)
 * Prefers FX snapshot on ap_payments; returns bank + FX for the detail popup.
 */
  async getSupplierPaymentDetails(paymentId: number): Promise<any> {
    this.logger.log(`[GET PAYMENT DETAILS] Payment ID : ${paymentId}`);

    const payment = await this.apPaymentRepository.findById(paymentId);

    if (!payment) {
      throw new NotFoundException('Supplier payment not found');
    }

    const [workflow, auditHistory] = await Promise.all([
      this.apPaymentWorkflowRepository.findByPaymentId(paymentId),
      this.apAuditRepository.getAuditHistory(paymentId),
    ]);

    const waitingRows = await this.purchaseDataSource.manager.query(
      `
      SELECT
          pw.*,
          sm.supplier_name
      FROM payment_waiting_list pw
      LEFT JOIN supplier_master sm
          ON pw.supplier_key = sm.supplier_key
      WHERE pw.payment_waiting_id = ?
      LIMIT 1
      `,
      [payment.source_payment_waiting_id],
    );

    const waiting = waitingRows.length > 0 ? waitingRows[0] : null;

    const ledger = payment.ledger_account_id
      ? await this.coaRepository.findOne(payment.ledger_account_id)
      : null;

    const invoiceState = payment.source_payment_waiting_id
      ? await this.defaultDataSource.getRepository(ApInvoiceState).findOne({
          where: { source_invoice_id: payment.source_payment_waiting_id },
        })
      : null;

    const localCurrencyDefault = await this.resolveLocalCurrency();
    const paymentAny = payment as any;

    // Prefer FX locked on ap_payments at voucher create
    const paymentCurrency = (
      paymentAny.currency ||
      invoiceState?.currency_code ||
      localCurrencyDefault
    )
      .toString()
      .trim()
      .toUpperCase();

    const localCurrency = (
      paymentAny.local_currency || localCurrencyDefault
    )
      .toString()
      .trim()
      .toUpperCase();

    let fxRate: number | null = null;
    if (paymentCurrency === localCurrency) {
      fxRate = 1;
    } else if (paymentAny.payment_fx_rate != null && Number(paymentAny.payment_fx_rate) > 0) {
      fxRate = Number(paymentAny.payment_fx_rate);
    } else if (invoiceState?.payment_fx_rate != null && Number(invoiceState.payment_fx_rate) > 0) {
      fxRate = Number(invoiceState.payment_fx_rate);
    } else if (invoiceState?.invoice_fx_rate != null && Number(invoiceState.invoice_fx_rate) > 0) {
      fxRate = Number(invoiceState.invoice_fx_rate);
    } else if (invoiceState?.exchange_rate != null && Number(invoiceState.exchange_rate) > 0) {
      fxRate = Number(invoiceState.exchange_rate);
    }

    const foreignAmount = Number(payment.amount_need_to_pay ?? payment.total_amount ?? 0);
    const foreignTotal = Number(payment.total_amount ?? foreignAmount);

    const localAmount =
      paymentAny.local_amount != null && Number(paymentAny.local_amount) > 0
        ? Number(paymentAny.local_amount)
        : fxRate != null
          ? Math.round(foreignAmount * fxRate * 100) / 100
          : null;

    const invoiceFxRate =
      invoiceState?.invoice_fx_rate != null
        ? Number(invoiceState.invoice_fx_rate)
        : invoiceState?.exchange_rate != null
          ? Number(invoiceState.exchange_rate)
          : null;

    const dateValue =
      payment.created_at ?? paymentAny.updated_at ?? payment.invoice_date ?? null;

    const userIds = Array.from(
      new Set(
        [
          payment.created_by,
          payment.slip_generated_by,
          workflow?.rejected_by,
          workflow?.bank_rejected_by,
          ...auditHistory.map((event) => event.performed_by),
        ]
          .filter((value): value is number => value != null)
          .map(Number),
      ),
    );

    const nameMap = new Map<number, string>();
    if (userIds.length) {
      const rows = await this.userDataSource.manager.query(
        `SELECT user_key, first_name, middle_name, last_name, username
         FROM users WHERE user_key IN (${userIds.map(() => '?').join(',')})`,
        userIds,
      );
      for (const row of rows) {
        nameMap.set(
          Number(row.user_key),
          [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ').trim() ||
            row.username ||
            `User #${row.user_key}`,
        );
      }
    }
    const createdByName =
      payment.created_by != null
        ? nameMap.get(Number(payment.created_by)) ?? null
        : null;
    const slipGeneratedByName =
      payment.slip_generated_by != null
        ? nameMap.get(Number(payment.slip_generated_by)) ?? null
        : null;

    return {
      paymentId: payment.id,
      voucherNumber: payment.receipt_no,
      paymentStatus: payment.payment_status,
      paymentMode: payment.payment_mode,
      paymentDate: dateValue,
      invoiceNumber: payment.invoice_number,
      invoiceDate: payment.invoice_date,

      supplierKey: waiting?.supplier_key ?? payment.supplier_key,
      supplierName: waiting?.supplier_name ?? null,

      amount: foreignAmount,
      totalAmount: foreignTotal,
      partialPaidAmount: payment.partial_paid_amount,
      creditAmount: payment.credit_amount,

      // FX
      currency: paymentCurrency,
      foreignAmount,
      exchangeRate: fxRate,
      paymentFxRate: fxRate,
      invoiceFxRate,
      localCurrency,
      localAmount,

      bank: {
        bankId: payment.bank_id,
        bankName: payment.bank_name,
        ledgerAccountId: payment.ledger_account_id,
        ledgerCode: ledger?.code ?? null,
        ledgerName: ledger?.name ?? null,
      },

      paymentDetails: {
        chequeNumber: payment.cheque_number,
        chequeDate: payment.cheque_date,
        ddNumber: payment.dd_number,
        ddIssueDate: payment.dd_issue_date,
        upiId: payment.upi_id,
        upiTransactionId: payment.upi_transaction_id,
        bankReference: payment.bank_reference,
      },

      invoiceDetails: {
        againstType: waiting?.against_type,
        paymentTerms: waiting?.payment_terms,
        licenseNumber: waiting?.license_number,
        orderFor: waiting?.order_for,
        currencyKey: waiting?.currency_key,
        taxAmount: waiting?.tax_amount != null ? Number(waiting.tax_amount) : 0,
        remark: waiting?.remark ?? payment.remark ?? null,
      },

      documents: {
        hasSlip: true,
        slipUrl: `/api/v1/ap/payments/${payment.id}/slip`,
      },

      createdBy: payment.created_by ?? null,
      createdByName,
      createdAt: dateValue,
      confirmedAt: payment.confirmed_at,
      remark: payment.remark ?? waiting?.remark ?? null,
      slipGeneratedBy: payment.slip_generated_by ?? null,
      slipGeneratedByName,
      slipGeneratedAt: payment.slip_generated_at ?? null,
      rejectionType: workflow?.rejection_type ?? null,
      rejectionReason:
        workflow?.rejection_reason ?? workflow?.bank_rejection_reason ?? null,
      rejectedBy: workflow?.rejected_by ?? workflow?.bank_rejected_by ?? null,
      rejectedByName:
        workflow?.rejected_by != null || workflow?.bank_rejected_by != null
          ? nameMap.get(Number(workflow.rejected_by ?? workflow.bank_rejected_by)) ?? null
          : null,
      rejectedAt: workflow?.rejected_at ?? workflow?.bank_rejected_at ?? null,
      bankStatus: workflow?.bank_status ?? 'PENDING',
      ovpSent: Boolean(workflow?.ovp_sent),
      ovpSentDate: workflow?.ovp_sent_date ?? null,
      ovpReferenceNo: workflow?.ovp_reference_no ?? null,
      auditHistory: auditHistory.map((event) => ({
        action: event.action,
        oldStatus: event.old_status ?? null,
        newStatus: event.new_status ?? null,
        oldValue: event.old_value ?? null,
        newValue: event.new_value ?? null,
        reason: event.reason ?? null,
        remarks: event.remarks ?? null,
        performedBy: event.performed_by,
        performedByName: nameMap.get(Number(event.performed_by)) ?? null,
        performedAt: event.performed_at?.toISOString() ?? null,
      })),
    };
  }

  async generateBankSlip(paymentId: number, currentUser: any) {
    return this.runSlipAction(paymentId, currentUser, 'BANK_SLIP_GENERATED', () =>
      this.bankSlipService.generateSlip(paymentId, currentUser),
    );
  }

  async regenerateBankSlip(paymentId: number, currentUser: any) {
    return this.runSlipAction(paymentId, currentUser, 'BANK_SLIP_REGENERATED', () =>
      this.bankSlipService.regenerateSlip(paymentId, currentUser),
    );
  }

  private async runSlipAction(
    paymentId: number,
    currentUser: any,
    action: 'BANK_SLIP_GENERATED' | 'BANK_SLIP_REGENERATED',
    generate: () => Promise<any>,
  ) {
    const userId = await this.supplierPaymentService.resolveUserId(currentUser);
    if (userId == null) {
      throw new BadRequestException('Authenticated user is required to generate a bank slip.');
    }

    const before = await this.apPaymentRepository.findById(paymentId);
    if (!before) throw new NotFoundException('Supplier payment not found');

    const result = await generate();

    const now = new Date();
    await this.defaultDataSource.transaction(async (m) => {
      // latest generator on the payment row
      await this.apPaymentRepository.updatePayment(
        paymentId,
        { slip_generated_by: userId, slip_generated_at: now },
        m,
      );
      // The generator records the initial status transition; record regenerations here.
      if (before.payment_status !== 'PAYMENT_CREATED') {
        await this.apAuditRepository.logEvent(
          {
            paymentId,
            sourceWaitingId: before.source_payment_waiting_id,
            action,
            oldStatus: before.payment_status,
            newStatus: 'BANK_SLIP_CREATED',
            newValue: JSON.stringify({ slipGeneratedBy: userId, at: now.toISOString() }),
            performedBy: userId,
          },
          m,
        );
      }
    });

    await this.syncDownstreamTablesAfterSlip(paymentId);
    return result;
  }

  async getBankSlipBuffer(paymentId: number) {
    return this.bankSlipService.downloadSlip(paymentId);
  }

  async getBankSlipInfo(paymentId: number) {
    return this.bankSlipService.getSlipInfo(paymentId);
  }

  async completePayment(
    paymentId: number,
    dto: CompletePaymentDto,
    proofFile: any,
    currentUser: any,
  ) {
    return this.supplierPaymentService.completePayment(
      paymentId,
      dto,
      proofFile,
      currentUser,
    );
  }

  /**
   * After a bank slip is successfully generated, keep the source
   * payment_waiting_list (and optionally commercial_invoice) in sync.
   */
  private async syncDownstreamTablesAfterSlip(
    paymentId: number,
  ): Promise<void> {
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment?.source_payment_waiting_id) {
      this.logger.warn(
        `[SLIP SYNC] Payment ${paymentId} has no source_payment_waiting_id – skipping waiting-list update`,
      );
      return;
    }

    // Keep the downstream invoice status in sync; payment and waiting-list state
    // are updated by the generator only on the first successful render.
    await this.purchaseRepository.markBankSlipGeneratedOnCommercialInvoice(
      payment.invoice_number,
      payment.supplier_key,
      payment.company_key,
    );

    this.logger.log(
      `[SLIP SYNC] payment=${paymentId} → commercial_invoice updated`,
    );
  }

  async getAging(asOfDateStr?: string): Promise<SupplierAgingResponse[]> {
    const asOfDate = asOfDateStr ? new Date(asOfDateStr) : new Date();

    const currencyMap: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();
    for (const curr of currencies) {
      currencyMap[String(curr.currency_key)] = curr.currency_code;
    }

    // Mirrors getSuppliers(): status='APPROVED', not soft-deleted.
    // Additionally excludes PAID — a paid bill has no outstanding aging.
    const rows = await this.purchaseDataSource.manager.query(
      `
      SELECT
        pw.supplier_key,
        pw.invoice_date,
        pw.amount_need_to_pay
      FROM payment_waiting_list pw
      WHERE pw.supplier_key IS NOT NULL
        AND (pw.deleted = b'0' OR pw.deleted IS NULL)
        AND pw.status = 'APPROVED'
        AND (pw.payment_status IS NULL OR pw.payment_status <> 'PAID')
        AND pw.invoice_date IS NOT NULL
      `,
    );

    if (!rows.length) return [];

    const supplierKeys = Array.from(new Set(rows.map((r: any) => Number(r.supplier_key))));

    const suppliers = await this.purchaseDataSource.getRepository(Supplier).find({
      where: { supplier_key: In(supplierKeys), is_delete: 0, active_status: 1 },
    });
    const supplierMap = new Map(suppliers.map((s) => [s.supplier_key, s]));

    const bucketMap = new Map<number, SupplierAgingResponse>();

    for (const row of rows) {
      const supplierKey = Number(row.supplier_key);
      const supplier = supplierMap.get(supplierKey);
      if (!supplier) continue; // inactive/deleted supplier — skip like getSuppliers does implicitly

      if (!bucketMap.has(supplierKey)) {
        bucketMap.set(supplierKey, {
          supplier_key: String(supplierKey),
          supplier_name: supplier.supplier_name,
          currency: currencyMap[String(supplier.supplier_currency)] || 'N/A',
          aging: { '0-30': 0, '31-60': 0, '61-90': 0, '91+': 0 },
        });
      }

      const ageDays = Math.floor(
        (asOfDate.getTime() - new Date(row.invoice_date).getTime()) / (1000 * 60 * 60 * 24),
      );
      const amount = Number(row.amount_need_to_pay || 0);
      const entry = bucketMap.get(supplierKey)!;

      if (ageDays <= 30) entry.aging['0-30'] += amount;
      else if (ageDays <= 60) entry.aging['31-60'] += amount;
      else if (ageDays <= 90) entry.aging['61-90'] += amount;
      else entry.aging['91+'] += amount;
    }

    return Array.from(bucketMap.values());
  }

  /**
   * Banks that can be used for an AP payment voucher:
   * company bank exists + ledger mapping exists (same rule createVoucher enforces).
   * `bank_id` is the bank_master.bank_key, which is what createVoucher / 
   * getBankConfiguration expect and what gets written to payment_waiting_list.bank_key.
   */
  async getMappedBanks() {
    const invDb = String((this.purchaseDataSource.options as any).database || '');

    const rows: any[] = await this.purchaseDataSource.manager.query(
      `SELECT bd.bank_key, bd.account_number, bd.swift_code, bd.bank_currency
      FROM ${invDb}.bank_details bd
      WHERE bd.module_name = 'BENEFICIARY'
        AND (bd.active_status = 1 OR bd.active_status IS NULL)
      ORDER BY bd.is_primary DESC, bd.bank_details_key ASC`,
    );

    const seen = new Set<number>();
    const result: any[] = [];

    for (const row of rows) {
      const bankKey = Number(row.bank_key);
      if (!bankKey || seen.has(bankKey)) continue; // one entry per bank, primary first
      seen.add(bankKey);

      const config = await this.bankConfigurationService.getBankConfiguration(bankKey);
      if (!config.hasLedgerMapping) continue; // only mapped banks

      result.push({
        bank_id: bankKey,
        bank_name: config.bankName ?? `Bank ${bankKey}`,
        swift_code: row.swift_code ?? null,
        account_number: row.account_number ?? null,
        currency: row.bank_currency ?? '',
        ledger_account_id: config.ledgerAccountId,
        ledger_code: config.ledgerCode ?? '',
        ledger_name: config.ledgerName ?? '',
        slip_template_exists: config.hasSlipTemplate,
        ap_ready: config.apReady,
      });
    }

    return result;
  }
}