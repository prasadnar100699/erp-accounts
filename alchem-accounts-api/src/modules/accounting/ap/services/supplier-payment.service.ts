// src/modules/accounting/ap/services/supplier-payment.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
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

@Injectable()
export class SupplierPaymentService {
  constructor(
    private readonly dataSource: DataSource,

    private readonly fiscalPeriodService: FiscalPeriodService,

    private readonly voucherNumberService: VoucherNumberService,

    private readonly apPaymentRepository: ApPaymentRepository,

    private readonly paymentWaitingRepository: PaymentWaitingRepository,

    private readonly apInvoiceStateRepository: ApInvoiceStateRepository,

    private readonly apAuditRepository: ApAuditRepository,

    private readonly eventPostingService: EventPostingService,
  ) {}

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
      const existsByWaiting = await this.apPaymentRepository.existsForWaitingInvoice(
        invoice.payment_waiting_id,
        queryRunner.manager,
      );

      const existsByInvoice = await this.apPaymentRepository.existsForInvoice(
        invoice.supplier_key ?? dto.supplierKey,
        invoice.invoice_number ?? dto.invoiceNumber,
        queryRunner.manager,
      );

      if (existsByWaiting || existsByInvoice) {
        throw new BadRequestException('Payment voucher already exists for this invoice.');
      }

      const paymentDate = dto.date ? new Date(dto.date) : new Date();
      const voucherType = bankConfig?.ledgerAccountId ? 'BANK_PAYMENT' : 'CASH_PAYMENT';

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
          [voucherNo]
        );

        if (existing.length === 0) break;

        attempts++;
        console.warn(`[VOUCHER COLLISION] ${voucherNo} already exists. Retrying... (${attempts}/${maxAttempts})`);
      }

      if (!voucherNo || attempts >= maxAttempts) {
        throw new BadRequestException('Could not generate a unique voucher number after multiple attempts.');
      }

      // === Get Fiscal Period ===
      const fiscalPeriod = await this.fiscalPeriodService.getFiscalPeriodForDate(paymentDate);
      const fiscalPeriodId = fiscalPeriod?.id ?? null;

      // Use camelCase as defined in CreateSupplierVoucherDto
      const finalBankId = dto.bankId ?? bankConfig.bankId;
      const finalBankName = dto.bankName ?? bankConfig.bankName;

      // === Create Payment Record ===
      const payment = await this.apPaymentRepository.createPayment(
        {
          source_payment_waiting_id: invoice.payment_waiting_id,
          supplier_key: invoice.supplier_key ?? dto.supplierKey,
          invoice_number: invoice.invoice_number ?? dto.invoiceNumber,
          invoice_date: invoice.invoice_date ?? (dto.invoiceDate ? new Date(dto.invoiceDate) : null),
          company_key: invoice.company_key ?? dto.companyKey ?? null,
          ledger_account_id: bankConfig.ledgerAccountId,
          total_amount: invoice.total_amount ?? dto.amount,
          amount_need_to_pay: dto.amount,
          partial_paid_amount: invoice.partial_paid_amount ?? 0,
          credit_amount: invoice.credit_amount ?? 0,
          payment_mode: dto.paymentMode ?? (bankConfig?.ledgerAccountId ? 'BANK_TRANSFER' : 'CASH'),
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
        },
        queryRunner.manager,
      );

      // === Update Related Records ===
      await this.paymentWaitingRepository.markPaymentCreated(
        invoice.payment_waiting_id,
      );

      const sourceInvoiceId = (invoice as any).source_invoice_id ?? invoice.payment_waiting_id;

      const existing = await this.apInvoiceStateRepository.findBySourceInvoiceId(
        sourceInvoiceId,
        queryRunner.manager,
      );

      if (existing) {
        await this.apInvoiceStateRepository.updateState(
          existing.id,
          {
            status: 'PAYMENT_CREATED',
            payment_date: paymentDate,
            outstanding_amount: Number(dto.amount),
            updated_at: new Date(),
          },
          queryRunner.manager,
        );
      } else {
        await this.apInvoiceStateRepository.createState(
          {
            source_invoice_id: sourceInvoiceId,
            supplier_key: invoice.supplier_key ?? dto.supplierKey,
            invoice_number: invoice.invoice_number ?? dto.invoiceNumber ?? undefined,
            invoice_date: invoice.invoice_date ?? (dto.invoiceDate ? new Date(dto.invoiceDate) : undefined),
            currency_code: dto.currency ?? 'BIF',
            total_amount: Number(dto.amount),
            outstanding_amount: Number(dto.amount),
            exchange_rate: 1,
            invoice_fx_rate: 1,
            company_key: invoice.company_key ?? dto.companyKey ?? undefined,
            status: 'PAYMENT_CREATED',
            is_closed: 'N',
          },
          queryRunner.manager,
        );
      }

      // === Audit Log ===
      await this.apAuditRepository.logAction(
        payment.id,
        'PAYMENT_CREATED',
        currentUser?.id ?? 0,
        'READY_FOR_PAYMENT',
        'PAYMENT_CREATED',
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
    // For now, international flow mirrors domestic
    return this.createDomesticPayment(invoice, bankConfig, dto, currentUser);
  }

  async completePayment(
    paymentId: number,
    dto: CompletePaymentDto,
    proofFile: { originalname?: string; path?: string; filename?: string; mimetype?: string } | string | undefined,
    currentUser: any,
  ): Promise<any> {
    const queryRunner = this.dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const payment = await this.apPaymentRepository.findById(paymentId, queryRunner.manager);

      if (!payment) {
        throw new BadRequestException('Payment not found.');
      }

      if (payment.payment_status === 'PAID') {
        throw new BadRequestException('Payment is already completed.');
      }

      const allowedStatuses = ['PAYMENT_CREATED', 'BANK_SLIP_CREATED', 'BANK_SLIP_GENERATED', 'IN_PROCESS'];
      if (!allowedStatuses.includes(payment.payment_status ?? '')) {
        throw new BadRequestException('Only payments in a payable state can be completed.');
      }

      const referenceNo = (dto.reference_no ?? dto.referenceNo ?? '').toString().trim();
      const proofFilePath = typeof proofFile === 'string'
        ? proofFile
        : proofFile?.path ?? dto.proof_file_path ?? proofFile?.filename ?? null;

      if (!referenceNo) {
        throw new BadRequestException('Reference number is required.');
      }

      if (!proofFilePath) {
        throw new BadRequestException('Proof file path is required.');
      }

      const completedAt = new Date();
      const oldStatus = payment.payment_status ?? 'READY_FOR_PAYMENT';

      // Get payment FX rate based on payment date
      // Resolve invoice state first
      const invoiceState = payment.source_payment_waiting_id
        ? await this.apInvoiceStateRepository.findBySourceInvoiceId(
            payment.source_payment_waiting_id,
            queryRunner.manager,
          )
        : null;

      const paymentCurrency =
        invoiceState?.currency_code ??
        payment.currency ??
        'BIF';

      // Payment FX rate (payment date).
      // If no FX rate exists for this currency/date, persist NULL instead of failing the payment.
      let paymentFxRate: number | null = 1;

      if (paymentCurrency.toUpperCase() !== 'BIF') {
        const rate = await this.dataSource.query(
          `
          SELECT exchange_rate
          FROM fx_daily_rates
          WHERE currency_code = ?
            AND rate_date = DATE(?)
          ORDER BY rate_id DESC
          LIMIT 1
          `,
          [
            paymentCurrency,
            completedAt,
          ],
        );

        if (!rate.length) {
          console.warn(
            `[SUPPLIER_PAYMENT] No FX rate found for ${paymentCurrency} on ${completedAt.toISOString().substring(0, 10)}. Persisting null exchange rate.`,
          );
          paymentFxRate = null;
        } else {
          paymentFxRate = Number(rate[0].exchange_rate);
        }
      }

      await this.apPaymentRepository.completePayment(
        paymentId,
        {
          payment_status: 'PAID',
          bank_reference: referenceNo,
          remark: dto.remarks ?? payment.remark,
          confirmed_by: currentUser?.id ?? null,
          confirmed_at: completedAt,
          slip_path: proofFilePath ?? payment.slip_path ?? null,
        },
        queryRunner.manager,
      );

      if (payment.source_payment_waiting_id) {
        const paidAmount = Number(payment.amount_need_to_pay ?? 0);

        // Always use the inventory connection – never the accounts queryRunner
        await this.paymentWaitingRepository.markPaidWithDetails(
          payment.source_payment_waiting_id,
          {
            paidAmount,
            bankReferenceNo: referenceNo,
          },
          // no manager  → repository will use its own inventory DataSource
        );

        await this.apInvoiceStateRepository.markClosed(
          payment.source_payment_waiting_id,
          completedAt,
          paymentFxRate,
          queryRunner.manager,   // this one is fine – ApInvoiceState lives in accounts DB
        );
      }

      await this.apAuditRepository.logAction(
        paymentId,
        'PAYMENT_COMPLETED',
        currentUser?.id ?? 0,
        oldStatus,
        'PAID',
        queryRunner.manager,
      );

      const referenceNoForPosting = payment.receipt_no?.trim() || `AP-${payment.id}`;
      const supplierKeyForPosting = payment.supplier_key != null ? payment.supplier_key : undefined;
      const companyKeyForPosting = payment.company_key != null ? String(payment.company_key) : undefined;
      const companyIdForPosting = payment.company_key != null ? Number(payment.company_key) : undefined;
      const amountForPosting = payment.amount_need_to_pay != null ? Number(payment.amount_need_to_pay) : 0;
      const totalAmountForPosting = payment.total_amount != null ? Number(payment.total_amount) : amountForPosting;
      const fiscalPeriodIdForPosting = payment.fiscal_period_id != null ? payment.fiscal_period_id : undefined;
      const narrationForPosting = payment.remark != null ? payment.remark : undefined;

      const postingContext: PostingContext = {
        reference_id: payment.id,
        reference_no: referenceNoForPosting,

        supplier_key: supplierKeyForPosting,
        company_key: companyKeyForPosting,
        company_id: companyIdForPosting,

        amount: amountForPosting,
        total_amount: totalAmountForPosting,

        payment_mode: payment.payment_mode ?? 'BANK',

        bank_id: payment.bank_id ?? undefined,
        debit_account_id: payment.ledger_account_id ?? undefined,

        fiscal_period_id: fiscalPeriodIdForPosting,

        narration: narrationForPosting,

        currency: paymentCurrency,
        exchange_rate: paymentFxRate ?? undefined,

        date: completedAt,
    };

    try {
      await this.eventPostingService.postEvent(
        'SUPPLIER_PAYMENT',
        postingContext,
        queryRunner,
      );
    } catch (error) {
      console.error(
        '[SUPPLIER_PAYMENT_POSTING_FAILED]',
        error,
      );

      throw error;
    }

    await queryRunner.commitTransaction();

      return {
        success: true,
        paymentId,
        paymentStatus: 'PAID',
        proofFilePath,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}
