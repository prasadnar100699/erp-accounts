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
import { ApFxRateService } from './ap-fx-rate.service';
import { FxSettlementService } from '../../fx/services/fx-settlement.service';

@Injectable()
export class SupplierPaymentService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectDataSource('users')
    private readonly userDataSource: DataSource,

    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly voucherNumberService: VoucherNumberService,
    private readonly apPaymentRepository: ApPaymentRepository,
    private readonly paymentWaitingRepository: PaymentWaitingRepository,
    private readonly apInvoiceStateRepository: ApInvoiceStateRepository,
    private readonly apAuditRepository: ApAuditRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly apFxRateService: ApFxRateService,
    private readonly fxSettlementService: FxSettlementService,
  ) {}

  /**
   * Creates the AP payment voucher — used for BOTH domestic and
   * international invoices (createInternationalPayment simply delegates
   * here).
   *
   * FX rules (AP side):
   *   payment rate  = dto.exchangeRate | dto.paymentRate | AP (BYR) rate on payment date
   *   invoice rate  = AP (BYR) rate on invoice date (only when ap_invoice_state
   *                   has no invoice_fx_rate yet) — so realized FX on
   *                   revaluation = amount × (payment_rate − invoice_rate)
   *                   is meaningful instead of always zero.
   * The payment rate is locked onto ap_payments (currency, payment_fx_rate,
   * local_currency, local_amount).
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
      // === Resolve logged-in user (user_key) — backend only, never from the DTO ===
      const userId = await this.resolveUserId(currentUser);
      if (userId == null) {
        throw new BadRequestException(
          'Authenticated user is required to create a payment voucher.',
        );
      }

      // === Resolve the exact payment-waiting invoice state ===
      // OPTION B: Proforma and commercial-invoice payment requests are
      // independent. Never resolve an AP state by supplier + invoice number:
      // a proforma and one or more commercial invoices can share the same
      // supplier and parent transaction, but each waiting-list row owns its
      // own payment balance. source_invoice_id is the payment_waiting_id.
      // Lock only this waiting-list row's AP state to serialize concurrent
      // voucher creation for this exact payment request source.
      const sourceInvoiceId = Number(invoice.payment_waiting_id);
      const invoiceStateRows = await queryRunner.manager.query(
        `SELECT id, source_invoice_id, supplier_key, invoice_number,
                company_key, currency_code, total_amount, outstanding_amount
           FROM ap_invoice_state
          WHERE source_invoice_id = ?
            AND supplier_key = ?
            AND invoice_number = ?
            AND (? IS NULL OR company_key = ?)
          ORDER BY id DESC
          LIMIT 1
          FOR UPDATE`,
        [
          sourceInvoiceId,
          Number(invoice.supplier_key ?? dto.supplierKey),
          String(invoice.invoice_number ?? dto.invoiceNumber ?? ''),
          invoice.company_key ?? dto.companyKey ?? null,
          invoice.company_key ?? dto.companyKey ?? null,
        ],
      );

      const lockedInvoiceState = invoiceStateRows?.[0] ?? null;

      // === Independent payment-request balance validation ===
      // Proforma and commercial requests are independent. A historical AP
      // state row is trusted only when source ID, supplier, invoice number,
      // and company all match this waiting-list row. This prevents stale or
      // cross-linked AP state from supplying another invoice's total.
      const requestedAmount = Number(dto.amount);
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
        throw new BadRequestException(
          'Payment amount must be greater than zero.',
        );
      }

      const invoiceTotal = Number(
        lockedInvoiceState?.total_amount ??
        invoice.total_amount ??
        dto.amount,
      );
      if (!Number.isFinite(invoiceTotal) || invoiceTotal <= 0) {
        throw new BadRequestException(
          'A valid commercial invoice total is required before creating a payment request.',
        );
      }

      const paymentTotals =
        await this.apPaymentRepository.getInvoicePaymentTotals(
          {
            waitingId: Number(invoice.payment_waiting_id),
            supplierKey: invoice.supplier_key ?? dto.supplierKey,
            invoiceNumber: invoice.invoice_number ?? dto.invoiceNumber,
            companyKey: invoice.company_key ?? dto.companyKey ?? null,
          },
          queryRunner.manager,
        );

      // payment_waiting_list.partial_paid_amount is updated on successful
      // payment completion. AP totals are scoped to this exact waiting row
      // AND matching supplier/invoice/company, so corrupt legacy rows with a
      // reused source_payment_waiting_id cannot reserve this invoice's balance.
      const waitingPaidAmount = Number(invoice.partial_paid_amount ?? 0);
      const paidAmount = Math.max(
        waitingPaidAmount,
        paymentTotals.paidAmount,
      );
      const creditAmount = Number(invoice.credit_amount ?? 0);
      const pendingReservedAmount = paymentTotals.pendingAmount;

      const outstandingAmount = Math.max(
        0,
        invoiceTotal - creditAmount - paidAmount - pendingReservedAmount,
      );

      const roundedRequested = Math.round(requestedAmount * 100) / 100;
      const roundedOutstanding = Math.round(outstandingAmount * 100) / 100;

      if (roundedRequested - roundedOutstanding > 0.009) {
        throw new BadRequestException(
          `Payment amount (${roundedRequested.toFixed(2)}) exceeds available invoice balance (${roundedOutstanding.toFixed(2)}). ` +
            `Invoice total: ${invoiceTotal.toFixed(2)}, paid: ${paidAmount.toFixed(2)}, ` +
            `active payment requests: ${pendingReservedAmount.toFixed(2)}, ` +
            `credit: ${creditAmount.toFixed(2)}.`,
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

      // Store bank_details_key: slip template assignments, ledger mapping and the
      // slip generator's company-bank lookup are all keyed by it.
      const finalBankId = bankConfig.bankDetailsKey ?? bankConfig.bankId;
      const finalBankName = dto.bankName ?? bankConfig.bankName;

      // ── Currency + FX ──
      const localCurrency = await this.apFxRateService.resolveLocalCurrency();

      const paymentCurrency = this.resolvePaymentCurrency(
        invoice,
        dto,
        localCurrency,
      );

      // Prefer explicit rate from DTO; otherwise resolve AP (BYR) rate
      // for the payment date.
      let paymentFxRate: number | null =
        dto.exchangeRate != null
          ? Number(dto.exchangeRate)
          : dto.paymentRate != null
            ? Number(dto.paymentRate)
            : null;

      if (paymentFxRate == null) {
        paymentFxRate = await this.apFxRateService.resolveApRateValue(
          paymentCurrency,
          paymentDate,
          localCurrency,
        );
      }

      if (paymentFxRate == null) {
        const dateStr = this.apFxRateService.toDateString(paymentDate);
        throw new BadRequestException(
          `Exchange rate not found for ${paymentCurrency} on ${dateStr}. ` +
            `Please add the conversion rate in Daily FX Rates before creating the payment voucher.`,
        );
      }

      if (!(Number(paymentFxRate) > 0)) {
        throw new BadRequestException(
          `Invalid exchange rate (${paymentFxRate}) for ${paymentCurrency}.`,
        );
      }

      const foreignAmount = Number(dto.amount);
      // Persist the original invoice total, never the current request amount.
      const foreignTotal = invoiceTotal;
      const localAmount =
        Math.round(foreignAmount * paymentFxRate * 100) / 100;
      const localTotal =
        Math.round(foreignTotal * paymentFxRate * 100) / 100;

      const createdAtLocal = new Date();
      const createdAtLocalStr = this.formatLocalDateTime(createdAtLocal);

      // === Create Payment Record ===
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
          created_by: userId,
          created_at: createdAtLocal,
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

      const existing =
        await this.apInvoiceStateRepository.findBySourceInvoiceId(
          sourceInvoiceId,
          queryRunner.manager,
        );

      // Invoice-date rate: keep any rate already on the state; otherwise
      // resolve the AP rate for the INVOICE date; last resort = payment rate.
      let invoiceFxRate: number | null =
        existing?.invoice_fx_rate != null && Number(existing.invoice_fx_rate) > 0
          ? Number(existing.invoice_fx_rate)
          : null;

      if (invoiceFxRate == null) {
        const invoiceDateForRate =
          invoice.invoice_date ?? dto.invoiceDate ?? paymentDate;
        invoiceFxRate = await this.apFxRateService.resolveApRateValue(
          paymentCurrency,
          invoiceDateForRate as any,
          localCurrency,
        );
      }
      if (invoiceFxRate == null) {
        invoiceFxRate = paymentFxRate;
      }

      if (existing) {
        await this.apInvoiceStateRepository.updateState(
          existing.id,
          {
            status: 'PAYMENT_CREATED',
            base_outstanding: existing.base_outstanding ?? Math.round(foreignTotal * invoiceFxRate * 100) / 100,
            currency_code: paymentCurrency,
            invoice_fx_rate: invoiceFxRate,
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
            total_amount: foreignTotal,
            outstanding_amount: foreignTotal,
            base_outstanding: Math.round(foreignTotal * invoiceFxRate * 100) / 100,
            exchange_rate: invoiceFxRate,
            invoice_fx_rate: invoiceFxRate,
            payment_fx_rate: null,
            company_key:
              invoice.company_key ?? dto.companyKey ?? undefined,
            status: 'PAYMENT_CREATED',
            is_closed: 'N',
          },
          queryRunner.manager,
        );
      }

      // === Audit Log ===
      const voucherCategory = dto.isInternational ? 'INTERNATIONAL' : 'DOMESTIC';
      await this.apAuditRepository.createAudit(
        {
          payment_id: payment.id,
          source_waiting_id: invoice.payment_waiting_id,
          action: 'PAYMENT_CREATED',
          old_status: 'READY_FOR_PAYMENT',
          new_status: 'PAYMENT_CREATED',
          new_value: JSON.stringify({
            voucherNumber: voucherNo,
            category: voucherCategory,
            createdBy: userId,
            createdAtLocal: createdAtLocalStr,
          }),
          remarks: `Voucher ${voucherNo} (${voucherCategory}) created by user #${userId} at ${createdAtLocalStr}`,
          performed_by: userId,
          performed_at: createdAtLocal,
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
        created_by: userId,
        created_at: createdAtLocalStr,
        bankId: payment.bank_id,
        bankName: payment.bank_name,
        currency: paymentCurrency,
        local_currency: localCurrency,
        exchange_rate: paymentFxRate,
        invoice_fx_rate: invoiceFxRate,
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

      const actorUserId = await this.resolveUserId(currentUser);
      if (actorUserId == null) {
        throw new BadRequestException(
          'Authenticated user is required to complete a payment.',
        );
      }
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
        'OVP_SENT',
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

      const paymentDateValue = dto.payment_date?.trim();
      const paymentDateMatch = paymentDateValue?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const completedAt = paymentDateValue
        ? new Date(`${paymentDateValue.slice(0, 10)}T00:00:00`)
        : new Date();
      if (
        paymentDateValue &&
        (!paymentDateMatch ||
          Number.isNaN(completedAt.getTime()) ||
          completedAt.getFullYear() !== Number(paymentDateMatch[1]) ||
          completedAt.getMonth() + 1 !== Number(paymentDateMatch[2]) ||
          completedAt.getDate() !== Number(paymentDateMatch[3]))
      ) {
        throw new BadRequestException('Invalid payment_date. Use a valid YYYY-MM-DD date.');
      }
      const oldStatus = payment.payment_status ?? 'READY_FOR_PAYMENT';

      const localCurrency = await this.apFxRateService.resolveLocalCurrency();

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

      // Rate priority at completion:
      //   1. explicit override on the complete call (dto.payment_rate / paymentRate)
      //   2. rate locked on ap_payments at voucher create
      //   3. ap_invoice_state.payment_fx_rate
      //   4. AP (BYR) rate resolved for the completion date
      // NOTE: ap_invoice_state.invoice_fx_rate is deliberately NOT used as a
      // payment-rate fallback any more — it is the invoice-date rate and
      // using it here would zero out realized FX.
      const overrideRate =
        dto.payment_rate != null
          ? Number(dto.payment_rate)
          : dto.paymentRate != null
            ? Number(dto.paymentRate)
            : null;

      let paymentFxRate: number | null =
        overrideRate != null && overrideRate > 0 ? overrideRate : null;

      // Resolve the actual settlement-date rate first. The voucher-creation rate
      // is only a fallback snapshot, not an automatic substitute for settlement date.
      if (paymentFxRate == null) {
        paymentFxRate = await this.apFxRateService.resolveApRateValue(
          paymentCurrency, completedAt, localCurrency,
        );
      }
      if (paymentFxRate == null || paymentFxRate <= 0) {
        paymentFxRate = (payment as any).payment_fx_rate != null && Number((payment as any).payment_fx_rate) > 0
          ? Number((payment as any).payment_fx_rate)
          : invoiceState?.payment_fx_rate != null && Number(invoiceState.payment_fx_rate) > 0
            ? Number(invoiceState.payment_fx_rate)
            : null;
      }

      // Strict: refuse if foreign and no rate
      if (
        paymentCurrency !== localCurrency.toUpperCase() &&
        paymentFxRate == null
      ) {
        const dateStr = this.apFxRateService.toDateString(completedAt);
        throw new BadRequestException(
          `Exchange rate not found for ${paymentCurrency} on ${dateStr}. ` +
            `Please add the conversion rate in Daily FX Rates before completing payment.`,
        );
      }

      const rateForPosting = paymentFxRate ?? 1;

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
          confirmed_by: actorUserId,
          confirmed_at: completedAt,
          slip_path: proofFilePath ?? payment.slip_path ?? null,
          payment_fx_rate: rateForPosting,
          currency: paymentCurrency,
          local_currency: localCurrency,
          local_amount: amountForPosting,
        } as any,
        queryRunner.manager,
      );

      await this.apAuditRepository.logAction(
        paymentId,
        'PAYMENT_COMPLETED',
        actorUserId,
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

      const referenceNoForPosting =
        payment.receipt_no?.trim() || `AP-${payment.id}`;
      const supplierKeyForPosting =
        payment.supplier_key != null ? payment.supplier_key : undefined;
      const companyKey = payment.company_key;
      if (companyKey == null) {
        throw new BadRequestException('Company is required to settle an accounts-payable invoice.');
      }
      const companyKeyForPosting = String(companyKey);
      const companyIdForPosting = Number(companyKey);
      const fiscalPeriodIdForPosting =
        payment.fiscal_period_id != null
          ? payment.fiscal_period_id
          : undefined;
      const narrationForPosting =
        payment.remark != null ? payment.remark : undefined;

      const isForeign = paymentCurrency !== localCurrency.toUpperCase();
      if (payment.supplier_key == null) {
        throw new BadRequestException('Supplier is required to settle an accounts-payable invoice.');
      }
      const supplierNameSnapshot = await this.paymentWaitingRepository.findSupplierName(payment.supplier_key);
      const fxSettlement = await this.fxSettlementService.settle({
            transactionType: 'SUPPLIER',
            paymentId: payment.id,
            invoiceId: payment.source_payment_waiting_id ?? payment.id,
            partyId: payment.supplier_key,
            partyName: supplierNameSnapshot ?? (payment as any).supplier_name ?? null,
            invoiceNumber: payment.invoice_number,
            invoiceDate: payment.invoice_date,
            paymentReference: referenceNo,
            proofPath: proofFilePath,
            bankName: payment.bank_name,
            rateSource: overrideRate != null ? 'USER_OVERRIDE' : 'PAYMENT_DATE_OR_STORED_RATE',
            companyKey,
            currency: paymentCurrency,
            localCurrency,
            foreignAmount,
            paymentRate: rateForPosting,
            paymentDate: completedAt,
            fiscalPeriodId: fiscalPeriodIdForPosting,
            bankReference: referenceNo,
            paymentMode: payment.payment_mode,
            bankId: payment.bank_id,
            narration: narrationForPosting,
            createdBy: actorUserId,
          }, queryRunner);

      const carryingLocalAmount = fxSettlement?.carryingLocalAmount ?? amountForPosting;
      const paymentLocalAmount = fxSettlement?.paymentLocalAmount ?? amountForPosting;
      if (payment.source_payment_waiting_id) {
        await this.paymentWaitingRepository.markPaidWithDetails(
          payment.source_payment_waiting_id,
          {
            paidAmount: foreignAmount,
            bankReferenceNo: referenceNo,
            paymentDate: completedAt,
            paymentStatus: fxSettlement.outstandingForeignAmount > 0 ? 'PARTIALLY_PAID' : 'PAID',
          },
        );
      }

      const postingContext: PostingContext = {
        reference_id: payment.id,
        reference_no: referenceNoForPosting,
        supplier_key: supplierKeyForPosting,
        company_key: companyKeyForPosting,
        company_id: companyIdForPosting,
        amount: carryingLocalAmount,
        total_amount: carryingLocalAmount,
        carrying_local_amount: carryingLocalAmount,
        payment_local_amount: paymentLocalAmount,
        realized_fx_difference: fxSettlement?.realizedFxDifference ?? 0,
        realized_fx_gain_amount: fxSettlement?.realizedFxGainAmount ?? 0,
        realized_fx_loss_amount: fxSettlement?.realizedFxLossAmount ?? 0,
        invoice_exchange_rate: fxSettlement.invoiceExchangeRate,
        payment_exchange_rate: rateForPosting,
        foreign_currency: isForeign ? paymentCurrency : undefined,
        foreign_amount: isForeign ? foreignAmount : undefined,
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
        const postingResult = await this.eventPostingService.postEvent(
          'SUPPLIER_PAYMENT',
          postingContext,
          queryRunner,
        );
        if (postingResult?.status !== 'SUCCESS' || !postingResult?.journalEntryId) {
          throw new BadRequestException(`Supplier payment accounting posting failed: ${JSON.stringify(postingResult)}`);
        }
        await this.fxSettlementService.markPosted(
          fxSettlement.settlementId,
          postingResult.journalEntryId,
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
        fx_settlement: {
          carrying_local_amount: fxSettlement.carryingLocalAmount,
          payment_local_amount: fxSettlement.paymentLocalAmount,
          realized_fx_difference: fxSettlement.realizedFxDifference,
          realized_fx_type: fxSettlement.realizedFxType,
          outstanding_foreign_amount: fxSettlement.outstandingForeignAmount,
        },
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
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

  private formatLocalDateTime(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
      `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    );
  }

  /** Resolves the logged-in user's user_key from the JWT user, with a DB fallback. */
  async resolveUserId(currentUser: any): Promise<number | null> {
    const rawId = [
      currentUser?.id,
      currentUser?.userId,
      currentUser?.user_id,
      currentUser?.user_key,
      currentUser?.userKey,
      currentUser?.sub,
    ].find((c) => c != null && Number.isFinite(Number(c)) && Number(c) > 0);
    if (rawId != null) return Number(rawId);

    // Token has no numeric id -> look the user up by username/email
    const ident = currentUser?.username ?? currentUser?.email ?? currentUser?.sub;
    if (!ident) return null;

    const rows = await this.userDataSource.query(
      `SELECT user_key FROM users WHERE username = ? OR email_id = ? LIMIT 1`,
      [String(ident), String(ident)],
    );
    return rows?.length ? Number(rows[0].user_key) : null;
  }
}