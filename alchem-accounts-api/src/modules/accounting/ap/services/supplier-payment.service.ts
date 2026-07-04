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

        // Verify uniqueness
        const existing = await queryRunner.manager.query(
          `SELECT 1 FROM ap_payments WHERE receipt_no = ? LIMIT 1`,
          [voucherNo]
        );

        if (existing.length === 0) {
          break; // Unique voucher found
        }

        attempts++;
        console.warn(`[VOUCHER COLLISION] ${voucherNo} already exists. Retrying... (${attempts}/${maxAttempts})`);
      }

      if (!voucherNo || attempts >= maxAttempts) {
        throw new BadRequestException(
          'Could not generate a unique voucher number after multiple attempts. Please try again.'
        );
      }

      // === Get Fiscal Period ===
      const fiscalPeriod = await this.fiscalPeriodService.getFiscalPeriodForDate(paymentDate);
      const fiscalPeriodId = fiscalPeriod?.id ?? null;

      // === Create Payment Record ===
      const payment = await this.apPaymentRepository.createPayment(
        {
          source_payment_waiting_id: invoice.payment_waiting_id,

          supplier_key: invoice.supplier_key ?? dto.supplierKey,

          invoice_number: invoice.invoice_number ?? dto.invoiceNumber,

          invoice_date:
            invoice.invoice_date ?? (dto.invoiceDate ? new Date(dto.invoiceDate) : null),

          company_key: invoice.company_key ?? dto.companyKey ?? null,

          ledger_account_id: bankConfig.ledgerAccountId,

          total_amount: invoice.total_amount ?? dto.amount,

          amount_need_to_pay: dto.amount,

          partial_paid_amount: invoice.partial_paid_amount ?? 0,

          credit_amount: invoice.credit_amount ?? 0,

          payment_mode: dto.paymentMode,

          remark: dto.narration,

          cheque_number: dto.chequeNumber,

          cheque_date: dto.chequeDate ? new Date(dto.chequeDate) : null,

          dd_number: dto.ddNumber,

          dd_issue_date: dto.ddIssueDate ? new Date(dto.ddIssueDate) : null,

          upi_id: dto.upiId,

          upi_transaction_id: dto.upiTransactionId,

          bank_reference: dto.bankReference,

          payment_status: 'PAYMENT_CREATED',

          bank_id: bankConfig.bankId,

          bank_name: bankConfig.bankName,

          receipt_no: voucherNo!,           // Non-null assertion (safe after check)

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

      await this.apInvoiceStateRepository.updatePaymentStatus(
        sourceInvoiceId,
        'PAYMENT_CREATED',
        paymentDate,
        queryRunner.manager,
      );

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
        await this.paymentWaitingRepository.markPaid(payment.source_payment_waiting_id, queryRunner.manager);
        await this.apInvoiceStateRepository.markClosed(
          payment.source_payment_waiting_id,
          completedAt,
          queryRunner.manager,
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
        currency: 'USD',
      };

      try {
        await this.eventPostingService.postEvent('SUPPLIER_PAYMENT', postingContext, queryRunner);
      } catch (postingError) {
        console.warn('[SUPPLIER_PAYMENT_POSTING_FAILED]', postingError);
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
