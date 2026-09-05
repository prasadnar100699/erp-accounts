// src/modules/accounting/ap/services/supplier-payment.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CompletePaymentDto } from '../dto/complete-payment.dto';

import { VoucherNumberService } from '../../voucher/services/voucher-number.service';
import { ApPaymentRepository } from '../repositories/ap-payment.repository';
import { PaymentWaitingRepository } from '../repositories/payment-waiting.repository';
import { ApInvoiceStateRepository } from '../repositories/ap-invoice-state.repository';
import { ApAuditRepository } from '../repositories/ap-audit.repository';
import { PaymentWaitingList } from '../../integration/entities/payment-waiting-list.entity';
import { BankConfigurationResult } from '../../bank/services/bank-configuration.service';
import { CreateSupplierVoucherDto } from '../dto/create-supplier-voucher.dto';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { EventPostingService } from '../../posting/services/event-posting.service';
import type { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { CompanyService } from '../../company/company.service';

@Injectable()
export class SupplierPaymentService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,

    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly voucherNumberService: VoucherNumberService,
    private readonly apPaymentRepository: ApPaymentRepository,
    private readonly paymentWaitingRepository: PaymentWaitingRepository,
    private readonly apInvoiceStateRepository: ApInvoiceStateRepository,
    private readonly apAuditRepository: ApAuditRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly companyService: CompanyService,
  ) {}

  private get userDb(): string {
    return (
      process.env.USER_DB_NAME?.trim() ||
      process.env.USER_SERVICE_DB_NAME?.trim() ||
      'alchem_user_service'
    );
  }

  /**
   * Creates the AP payment voucher — used for BOTH domestic and
   * international invoices (createInternationalPayment simply delegates
   * here). The invoice currency and the FX rate resolved/applied at
   * creation time are persisted directly onto ap_payments
   * (currency, payment_fx_rate, local_currency, local_amount) so the rate
   * actually charged on this voucher is preserved even if ap_invoice_state
   * is later revalued.
   */
  async createDomesticPayment(
    invoice: PaymentWaitingList,
    bankConfig: BankConfigurationResult,
    dto: CreateSupplierVoucherDto,
    currentUser: any,
  ): Promise<any> {
    const queryRunner = this.dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // === Duplicate Payment Checks ===
      const existsByWaiting =
        await this.apPaymentRepository.existsForWaitingInvoice(
          invoice.payment_waiting_id,
          queryRunner.manager,
        );

      const existsByInvoice = await this.apPaymentRepository.existsForInvoice(
        invoice.supplier_key ?? dto.supplierKey,
        invoice.invoice_number ?? dto.invoiceNumber,
        queryRunner.manager,
      );

      if (existsByWaiting || existsByInvoice) {
        throw new BadRequestException(
          'Payment voucher already exists for this invoice.',
        );
      }

      const paymentDate = dto.date ? new Date(dto.date) : new Date();
      const voucherType = bankConfig?.ledgerAccountId
        ? 'BANK_PAYMENT'
        : 'CASH_PAYMENT';

      // === Generate Unique Voucher Number with Retry ===
      let voucherNo: string | undefined;
      let attempts = 0;
      const maxAttempts = 5;

      while (attempts < maxAttempts) {
        voucherNo = await this.voucherNumberService.generateVoucherNumber(
          voucherType,
          paymentDate,
          queryRunner,
        );

        const existing = await queryRunner.manager.query(
          `SELECT 1 FROM ap_payments WHERE receipt_no = ? LIMIT 1`,
          [voucherNo],
        );

        if (existing.length === 0) break;

        attempts++;
        console.warn(
          `[VOUCHER COLLISION] ${voucherNo} already exists. Retrying... (${attempts}/${maxAttempts})`,
        );
      }

      if (!voucherNo || attempts >= maxAttempts) {
        throw new BadRequestException(
          'Could not generate a unique voucher number after multiple attempts.',
        );
      }

      // === Get Fiscal Period ===
      const fiscalPeriod =
        await this.fiscalPeriodService.getFiscalPeriodForDate(paymentDate);
      const fiscalPeriodId = fiscalPeriod?.id ?? null;

      const finalBankId = dto.bankId ?? bankConfig.bankId;
      const finalBankName = dto.bankName ?? bankConfig.bankName;

      // ── Currency + FX (same rules as PurchaseSyncService.syncInvoice) ──
      // This logic is identical for domestic and international invoices —
      // the only thing that differs between them is which bank/ledger gets
      // resolved upstream in ApService.createVoucher(). The rate resolved
      // here is what gets locked onto this voucher permanently.
      const localCurrency = await this.resolveLocalCurrency(
        invoice.company_key ?? dto.companyKey,
      );

      const paymentCurrency = this.resolvePaymentCurrency(
        invoice,
        dto,
        localCurrency,
      );

      // Prefer explicit rate from DTO; otherwise resolve from daily rates
      let paymentFxRate: number | null =
        (dto as any).exchangeRate != null
          ? Number((dto as any).exchangeRate)
          : (dto as any).paymentRate != null
            ? Number((dto as any).paymentRate)
            : null;

      if (paymentFxRate == null) {
        paymentFxRate = await this.resolveFxRate(
          paymentCurrency,
          paymentDate,
          localCurrency,
        );
      }

      if (paymentFxRate == null) {
        const dateStr = paymentDate.toISOString().slice(0, 10);
        throw new BadRequestException(
          `Exchange rate not found for ${paymentCurrency} on ${dateStr}. ` +
            `Please add the conversion rate in Daily FX Rates before creating the payment voucher.`,
        );
      }

      if (Number(paymentFxRate) <= 0) {
        throw new BadRequestException(
          `Invalid exchange rate (${paymentFxRate}) for ${paymentCurrency}.`,
        );
      }

      const foreignAmount = Number(dto.amount);
      const foreignTotal = Number(invoice.total_amount ?? dto.amount);
      const localAmount =
        Math.round(foreignAmount * paymentFxRate * 100) / 100;
      const localTotal =
        Math.round(foreignTotal * paymentFxRate * 100) / 100;

      // === Create Payment Record ===
      // Operational amounts stay in FOREIGN currency (matches waiting list /
      // purchase invoice state). currency / payment_fx_rate / local_currency
      // / local_amount are the FX snapshot locked in at voucher-creation
      // time — requires the ap_payments migration adding these 4 columns
      // (see 2026-08-29-add-fx-columns-to-ap-payments.sql).
      const payment = await this.apPaymentRepository.createPayment(
        {
          source_payment_waiting_id: invoice.payment_waiting_id,
          supplier_key: invoice.supplier_key ?? dto.supplierKey,
          invoice_number: invoice.invoice_number ?? dto.invoiceNumber,
          invoice_date:
            invoice.invoice_date ??
            (dto.invoiceDate ? new Date(dto.invoiceDate) : null),
          company_key: invoice.company_key ?? dto.companyKey ?? null,
          ledger_account_id: bankConfig.ledgerAccountId,
          total_amount: foreignTotal,
          amount_need_to_pay: foreignAmount,
          partial_paid_amount: invoice.partial_paid_amount ?? 0,
          credit_amount: invoice.credit_amount ?? 0,
          payment_mode:
            dto.paymentMode ??
            (bankConfig?.ledgerAccountId ? 'BANK_TRANSFER' : 'CASH'),
          remark: dto.narration,
          cheque_number: dto.chequeNumber,
          cheque_date: dto.chequeDate ? new Date(dto.chequeDate) : null,
          dd_number: dto.ddNumber,
          dd_issue_date: dto.ddIssueDate ? new Date(dto.ddIssueDate) : null,
          upi_id: dto.upiId,
          upi_transaction_id: dto.upiTransactionId,
          bank_reference: dto.bankReference,
          payment_status: 'PAYMENT_CREATED',
          bank_id: finalBankId,
          bank_name: finalBankName,
          receipt_no: voucherNo!,
          fiscal_period_id: fiscalPeriodId,
          created_by: currentUser?.id ?? null,
          // ── FX snapshot, locked at voucher creation ──
          currency: paymentCurrency,
          payment_fx_rate: paymentFxRate,
          local_currency: localCurrency,
          local_amount: localAmount,
        } as any,
        queryRunner.manager,
      );

      // === Update Related Records ===
      await this.paymentWaitingRepository.markPaymentCreated(
        invoice.payment_waiting_id,
      );

      const sourceInvoiceId =
        (invoice as any).source_invoice_id ?? invoice.payment_waiting_id;

      const existing =
        await this.apInvoiceStateRepository.findBySourceInvoiceId(
          sourceInvoiceId,
          queryRunner.manager,
        );

      if (existing) {
        await this.apInvoiceStateRepository.updateState(
          existing.id,
          {
            status: 'PAYMENT_CREATED',
            payment_date: paymentDate,
            outstanding_amount: foreignAmount,
            currency_code: paymentCurrency,
            updated_at: new Date(),
          },
          queryRunner.manager,
        );
      } else {
        await this.apInvoiceStateRepository.createState(
          {
            source_invoice_id: sourceInvoiceId,
            supplier_key: invoice.supplier_key ?? dto.supplierKey,
            invoice_number:
              invoice.invoice_number ?? dto.invoiceNumber ?? undefined,
            invoice_date:
              invoice.invoice_date ??
              (dto.invoiceDate ? new Date(dto.invoiceDate) : undefined),
            currency_code: paymentCurrency,
            total_amount: foreignAmount,
            outstanding_amount: foreignAmount,
            exchange_rate: paymentFxRate,
            invoice_fx_rate: paymentFxRate,
            company_key:
              invoice.company_key ?? dto.companyKey ?? undefined,
            status: 'PAYMENT_CREATED',
            is_closed: 'N',
          },
          queryRunner.manager,
        );
      }

      // === Audit Log ===
      // fx snapshot as of voucher creation, then the query-runner manager.
      await this.apAuditRepository.logAction(
        payment.id,
        'PAYMENT_CREATED',
        currentUser?.id ?? 0,
        'READY_FOR_PAYMENT',
        'PAYMENT_CREATED',
        {
          invoice_currency: paymentCurrency,
          foreign_amount: foreignAmount,
          fx_rate: paymentFxRate,
          local_currency: localCurrency,
          local_amount: localAmount,
        },
        queryRunner.manager,
      );

      await queryRunner.commitTransaction();

      return {
        success: true,
        paymentId: payment.id,
        voucherNumber: voucherNo,
        paymentStatus: payment.payment_status,
        bankId: payment.bank_id,
        bankName: payment.bank_name,
        // FX — same shape as purchase invoice sync response
        currency: paymentCurrency,
        local_currency: localCurrency,
        exchange_rate: paymentFxRate,
        foreign_amount: foreignAmount,
        local_amount: localAmount,
        foreign_total: foreignTotal,
        local_total: localTotal,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      console.error('[SUPPLIER PAYMENT ERROR]', error);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async createInternationalPayment(
    invoice: PaymentWaitingList,
    bankConfig: BankConfigurationResult,
    dto: CreateSupplierVoucherDto,
    currentUser: any,
  ): Promise<any> {
    return this.createDomesticPayment(invoice, bankConfig, dto, currentUser);
  }

  async completePayment(
    paymentId: number,
    dto: CompletePaymentDto,
    proofFile:
      | {
          originalname?: string;
          path?: string;
          filename?: string;
          mimetype?: string;
        }
      | string
      | undefined,
    currentUser: any,
  ): Promise<any> {
    const queryRunner = this.dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const payment = await this.apPaymentRepository.findById(
        paymentId,
        queryRunner.manager,
      );

      if (!payment) {
        throw new BadRequestException('Payment not found.');
      }

      if (payment.payment_status === 'PAID') {
        throw new BadRequestException('Payment is already completed.');
      }

      const allowedStatuses = [
        'PAYMENT_CREATED',
        'BANK_SLIP_CREATED',
        'BANK_SLIP_GENERATED',
        'IN_PROCESS',
      ];
      if (!allowedStatuses.includes(payment.payment_status ?? '')) {
        throw new BadRequestException(
          'Only payments in a payable state can be completed.',
        );
      }

      const referenceNo = (dto.reference_no ?? dto.referenceNo ?? '')
        .toString()
        .trim();
      const proofFilePath =
        typeof proofFile === 'string'
          ? proofFile
          : proofFile?.path ??
            dto.proof_file_path ??
            proofFile?.filename ??
            null;

      if (!referenceNo) {
        throw new BadRequestException('Reference number is required.');
      }

      if (!proofFilePath) {
        throw new BadRequestException('Proof file path is required.');
      }

      const completedAt = new Date();
      const oldStatus = payment.payment_status ?? 'READY_FOR_PAYMENT';

      const localCurrency = await this.resolveLocalCurrency(
        payment.company_key,
      );

      // Prefer the FX snapshot stored directly on ap_payments (locked in at
      // create time); fall back to ap_invoice_state for rows created before
      // the currency/payment_fx_rate columns existed.
      const invoiceState = payment.source_payment_waiting_id
        ? await this.apInvoiceStateRepository.findBySourceInvoiceId(
            payment.source_payment_waiting_id,
            queryRunner.manager,
          )
        : null;

      const paymentCurrency = (
        (payment as any).currency ??
        invoiceState?.currency_code ??
        localCurrency
      )
        .toString()
        .toUpperCase();

      // Prefer rate locked at create; else resolve for completion date
      let paymentFxRate: number | null =
        (payment as any).payment_fx_rate != null
          ? Number((payment as any).payment_fx_rate)
          : invoiceState?.invoice_fx_rate != null
            ? Number(invoiceState.invoice_fx_rate)
            : null;

      if (paymentFxRate == null) {
        paymentFxRate = await this.resolveFxRate(
          paymentCurrency,
          completedAt,
          localCurrency,
        );
      }

      // Strict (same as purchase): refuse if foreign and no rate
      if (
        paymentCurrency !== localCurrency.toUpperCase() &&
        paymentFxRate == null
      ) {
        const dateStr = completedAt.toISOString().slice(0, 10);
        throw new BadRequestException(
          `Exchange rate not found for ${paymentCurrency} on ${dateStr}. ` +
            `Please add the conversion rate in Daily FX Rates before completing payment.`,
        );
      }

      const rateForPosting = paymentFxRate ?? 1;

      // ── FX amounts, computed once here — used by the ap_payments update
      // below, the audit log, and the GL posting further down. Must be
      // declared before completePayment() since local_amount needs it. ──
      const foreignAmount =
        payment.amount_need_to_pay != null
          ? Number(payment.amount_need_to_pay)
          : 0;
      const foreignTotal =
        payment.total_amount != null
          ? Number(payment.total_amount)
          : foreignAmount;

      const amountForPosting =
        Math.round(foreignAmount * rateForPosting * 100) / 100;
      const totalAmountForPosting =
        Math.round(foreignTotal * rateForPosting * 100) / 100;

      await this.apPaymentRepository.completePayment(
        paymentId,
        {
          payment_status: 'PAID',
          bank_reference: referenceNo,
          remark: dto.remarks ?? payment.remark,
          confirmed_by: currentUser?.id ?? null,
          confirmed_at: completedAt,
          slip_path: proofFilePath ?? payment.slip_path ?? null,
          // Persist the rate actually used for posting, in case it had to
          // be re-resolved here (payment created before columns existed,
          // or no rate was locked at creation for some other reason).
          payment_fx_rate: rateForPosting,
          currency: paymentCurrency,
          local_currency: localCurrency,
          local_amount: amountForPosting,
        } as any,
        queryRunner.manager,
      );

      if (payment.source_payment_waiting_id) {
        const paidAmount = Number(payment.amount_need_to_pay ?? 0);

        await this.paymentWaitingRepository.markPaidWithDetails(
          payment.source_payment_waiting_id,
          {
            paidAmount,
            bankReferenceNo: referenceNo,
          },
        );

        await this.apInvoiceStateRepository.markClosed(
          payment.source_payment_waiting_id,
          completedAt,
          rateForPosting,
          queryRunner.manager,
        );
      }

      // fx snapshot as of completion, then the query-runner manager.
      await this.apAuditRepository.logAction(
        paymentId,
        'PAYMENT_COMPLETED',
        currentUser?.id ?? 0,
        oldStatus,
        'PAID',
        {
          invoice_currency: paymentCurrency,
          foreign_amount: foreignAmount,
          fx_rate: rateForPosting,
          local_currency: localCurrency,
          local_amount: amountForPosting,
        },
        queryRunner.manager,
      );

      // ── FX conversion (journal/GL in local currency) ──
      // foreignAmount / foreignTotal / amountForPosting / totalAmountForPosting
      // already computed above.

      const referenceNoForPosting =
        payment.receipt_no?.trim() || `AP-${payment.id}`;
      const supplierKeyForPosting =
        payment.supplier_key != null ? payment.supplier_key : undefined;
      const companyKeyForPosting =
        payment.company_key != null
          ? String(payment.company_key)
          : undefined;
      const companyIdForPosting =
        payment.company_key != null
          ? Number(payment.company_key)
          : undefined;
      const fiscalPeriodIdForPosting =
        payment.fiscal_period_id != null
          ? payment.fiscal_period_id
          : undefined;
      const narrationForPosting =
        payment.remark != null ? payment.remark : undefined;

      const postingContext: PostingContext = {
        reference_id: payment.id,
        reference_no: referenceNoForPosting,
        supplier_key: supplierKeyForPosting,
        company_key: companyKeyForPosting,
        company_id: companyIdForPosting,
        amount: amountForPosting,
        total_amount: totalAmountForPosting,
        foreign_currency: paymentCurrency !== localCurrency.toUpperCase() ? paymentCurrency : undefined,
        foreign_amount: paymentCurrency !== localCurrency.toUpperCase() ? foreignAmount : undefined,
        exchange_rate: rateForPosting === 1 ? undefined : rateForPosting,
        payment_mode: payment.payment_mode ?? 'BANK',
        bank_id: payment.bank_id ?? undefined,
        debit_account_id: payment.ledger_account_id ?? undefined,
        fiscal_period_id: fiscalPeriodIdForPosting,
        narration: narrationForPosting,
        currency: localCurrency,
        date: completedAt,
      };

      try {
        await this.eventPostingService.postEvent(
          'SUPPLIER_PAYMENT',
          postingContext,
          queryRunner,
        );
      } catch (error) {
        console.error('[SUPPLIER_PAYMENT_POSTING_FAILED]', error);
        throw error;
      }

      await queryRunner.commitTransaction();

      return {
        success: true,
        paymentId,
        paymentStatus: 'PAID',
        proofFilePath,
        currency: localCurrency,
        exchange_rate: rateForPosting === 1 ? null : rateForPosting,
        foreign_amount: foreignAmount,
        local_amount: amountForPosting,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async resolveLocalCurrency(
    _companyKey?: number | string | null,
  ): Promise<string> {
    try {
      const profile = await this.companyService.getCompanyProfile();
      const code = profile?.default_currency;
      if (code && String(code).trim()) {
        return String(code).trim().toUpperCase();
      }
    } catch (e) {
      console.warn(
        '[SUPPLIER_PAYMENT] Could not load company default_currency',
        e,
      );
    }
    return 'BIF';
  }

  private resolvePaymentCurrency(
    invoice: any,
    dto: CreateSupplierVoucherDto,
    localCurrency: string,
  ): string {
    const fromDto = dto.currency?.toString().trim();
    if (fromDto) return fromDto.toUpperCase();

    const fromInvoice =
      invoice?.currency_code ||
      invoice?.currency ||
      (invoice as any)?.currencyCode;
    if (fromInvoice) return String(fromInvoice).trim().toUpperCase();

    return localCurrency.toUpperCase();
  }

  private async resolveFxRate(
    currencyCode: string,
    rateDate: Date,
    localCurrency: string,
  ): Promise<number | null> {
    const code = (currencyCode || localCurrency).toUpperCase();
    if (code === localCurrency.toUpperCase()) {
      return 1;
    }

    const dateStr =
      rateDate instanceof Date
        ? rateDate.toISOString().slice(0, 10)
        : String(rateDate).substring(0, 10);

    // Exact date match
    const exact = await this.inventoryDataSource.query(
      `
      SELECT
        COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) = DATE(?)
        AND IFNULL(f.is_delete, 0) = 0
        AND IFNULL(f.active_status, 1) = 1
      ORDER BY f.forex_rate_key DESC
      LIMIT 1
      `,
      [code, dateStr],
    );

    if (exact?.length && Number(exact[0].exchange_rate) > 0) {
      return Number(exact[0].exchange_rate);
    }

    // Nearest earlier rate (purchase-style fallback)
    const fallback = await this.inventoryDataSource.query(
      `
      SELECT
        COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
      AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) <= DATE(?)
        AND IFNULL(f.is_delete, 0) = 0
        AND IFNULL(f.active_status, 1) = 1
      ORDER BY f.forex_rate_date DESC, f.forex_rate_key DESC
      LIMIT 1
      `,
      [code, dateStr],
    );

    if (fallback?.length && Number(fallback[0].exchange_rate) > 0) {
      return Number(fallback[0].exchange_rate);
    }

    return null;
  }
}