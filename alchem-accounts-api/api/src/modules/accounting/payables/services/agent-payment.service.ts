// src/modules/accounting/payables/services/agent-payment.service.ts
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as path from 'path';
import PDFDocument from 'pdfkit';

import { AgentPaymentRepository } from '../repositories/agent-payment.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { FxSettlementService } from '../../fx/services/fx-settlement.service';

import { BankSlipFactory } from '../../bank-slip/factory/bank-slip.factory';
import { PdfService } from '../../bank-slip/services/pdf.service';
import { BankSlipTemplateRepository } from '../../bank-slip/repositories/bank-slip-template.repository';
import { SlipData } from '../../bank-slip/interfaces/slip-data.interface';
import { numberToWords } from '../../bank-slip/utils/number-to-words';

import { CreateAgentPaymentDto } from '../dto/agent/create-agent-payment.dto';
import { CreateInternationalAgentPaymentDto } from '../dto/agent/create-international-agent-payment.dto';
import { ConfirmAgentPaymentDto } from '../dto/agent/confirm-agent-payment.dto';

const AGENT_PAYMENT_EVENT_CODE = 'AGENT_PAYMENT';

@Injectable()
export class AgentPaymentService {
  private readonly logger = new Logger(AgentPaymentService.name);
  private readonly slipStorageDir = path.resolve(process.cwd(), 'storage', 'agent-bank-slips');
  private readonly voucherStorageDir = path.resolve(process.cwd(), 'storage', 'agent-payment-receipt');

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
    private readonly agentPaymentRepository: AgentPaymentRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly bankSlipFactory: BankSlipFactory,
    private readonly pdfService: PdfService,
    private readonly bankSlipTemplateRepository: BankSlipTemplateRepository,
    private readonly fxSettlementService: FxSettlementService,
  ) {}

  async getAccountingPreview() {
    const rows = await this.agentPaymentRepository.findAccountingPreview();
    return {
      event_code: AGENT_PAYMENT_EVENT_CODE,
      lines: rows.map((row) => ({
        sequence: row.sequence,
        entry_type: row.entry_type,
        account_id: row.account_id,
        account_code: row.code,
        account_name: row.name,
        is_dynamic: !!row.is_dynamic,
        dynamic_source: row.dynamic_source,
        description: row.description,
      })),
    };
  }

  async createPayment(paymentWaitingId: number, dto: CreateAgentPaymentDto, createdBy?: number) {
    const invoice = await this.agentPaymentRepository.findPaymentWaitingById(paymentWaitingId);
    if (!invoice) {
      throw new NotFoundException(`Agent Invoice ${paymentWaitingId} not found`);
    }

    const existing = await this.agentPaymentRepository.findExistingPayment(paymentWaitingId);
    if (existing) {
      return {
        success: false,
        message: 'Payment voucher already exists for this invoice',
        payment_id: existing.id,
        voucher_number: existing.voucher_number,
        already_exists: true,
      };
    }

    const invoiceStateRows = await this.dataSource.query(
      `SELECT outstanding_amount FROM ap_invoice_state WHERE source_invoice_id = ? LIMIT 1`,
      [paymentWaitingId],
    );
    const currentOutstanding = invoiceStateRows?.[0]?.outstanding_amount;
    const amountForeign = Number(dto.amount ?? currentOutstanding ?? invoice.amount_need_to_pay ?? invoice.total_amount ?? 0);
    if (amountForeign <= 0) {
      throw new BadRequestException('Agent invoice has zero/negative outstanding amount');
    }
    if (currentOutstanding != null && amountForeign - Number(currentOutstanding) > 0.000001) {
      throw new BadRequestException(`Payment amount (${amountForeign}) exceeds agent invoice outstanding (${currentOutstanding}).`);
    }

    const paymentCurrency = String(await this.agentPaymentRepository.findCurrencyCode(
      invoice.forwarding_agent_key,
    )).trim().toUpperCase();
    const invoiceDate = invoice.invoice_date ? new Date(invoice.invoice_date) : new Date();
    const localCurrency = await this.resolveLocalCurrency(invoice.company_key);
    const paymentFxRate = await this.resolveFxRate(paymentCurrency, invoiceDate, localCurrency);
    if (paymentFxRate == null) {
      const dateStr = invoiceDate.toISOString().slice(0, 10);
      throw new BadRequestException(
        `Exchange rate not found for ${paymentCurrency} on ${dateStr}. ` +
          'Add the rate in Daily FX Rates before creating the payment.',
      );
    }
    const amountLocal = Math.round(amountForeign * paymentFxRate * 100) / 100;

    // Detect international the same way the list/UI does
    const isInternational =
      String(invoice.transaction_type ?? '').toLowerCase() === 'international' ||
      String(dto.payment_mode ?? '').toUpperCase() === 'BANK_TRANSFER';

    let fiscalPeriodId = dto.fiscal_period_id;
    if (fiscalPeriodId) {
      await this.fiscalPeriodService.validateFiscalPeriod(fiscalPeriodId);
    } else {
      const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();
      if (!period) throw new BadRequestException('No active fiscal period configured');
      fiscalPeriodId = period.id;
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const paymentId = await this.agentPaymentRepository.createPayment(
        {
          payment_waiting_id: paymentWaitingId,
          agent_key: invoice.forwarding_agent_key,
          company_key: invoice.company_key,
          invoice_number: invoice.invoice_number,
          invoice_date: invoice.invoice_date,
          amount: amountForeign,
          payment_mode: dto.payment_mode,
          ledger_account_id: dto.ledger_account_id,
          reference_no: dto.reference_no,
          narration: dto.narration,
          fiscal_period_id: fiscalPeriodId,
          currency_code: paymentCurrency,
          exchange_rate: paymentFxRate,
          local_currency: localCurrency,
          local_amount: amountLocal,
          payment_status: 'PAYMENT_CREATED',
          created_by: createdBy ?? dto.created_by ?? 1,
          is_posted: false,
        },
        queryRunner,
      );

      await this.agentPaymentRepository.initializeAgentPaymentWorkflow(
        paymentId,
        createdBy ?? dto.created_by ?? 1,
        queryRunner,
      );

      // ── Domestic: post to GL immediately ──────────────────────────────
      // ── International: defer posting until confirmPayment() ───────────
      if (!isInternational) {
        const agentNameSnapshot = await this.agentPaymentRepository.findAgentName(invoice.forwarding_agent_key);
        const fxSettlement = await this.fxSettlementService.settle({
          transactionType: 'AGENT',
          paymentId,
          invoiceId: paymentWaitingId,
          partyId: invoice.forwarding_agent_key,
          partyName: agentNameSnapshot ?? (invoice as any).agent_name ?? (invoice as any).supplier_name ?? null,
          invoiceNumber: invoice.invoice_number,
          invoiceDate: invoice.invoice_date,
          paymentReference: dto.reference_no,
          bankName: (invoice as any).bank_name ?? null,
          rateSource: 'INVOICE_DATE_RATE',
          companyKey: invoice.company_key,
          currency: paymentCurrency,
          localCurrency,
          foreignAmount: amountForeign,
          paymentRate: paymentFxRate,
          paymentDate: invoiceDate,
          fiscalPeriodId,
          bankReference: dto.reference_no,
          paymentMode: dto.payment_mode,
          bankId: (dto as any).bank_id,
          narration: dto.narration,
          createdBy: createdBy,
        }, queryRunner);
        const context: PostingContext = {
          reference_type: 'AGENT_INVOICE',
          reference_id: paymentId,
          reference_no: invoice.invoice_number,
          invoice_number: invoice.invoice_number,
          date: invoiceDate,
          payment_date: invoiceDate,
          supplier_key: invoice.forwarding_agent_key,
          supplier_id: invoice.forwarding_agent_key,
          agent_key: invoice.forwarding_agent_key,
          company_key: invoice.company_key ? String(invoice.company_key) : undefined,
          company_id: Number(invoice.company_key) || 1,
          amount: fxSettlement.carryingLocalAmount,
          total_amount: fxSettlement.carryingLocalAmount,
          net_amount: fxSettlement.carryingLocalAmount,
          carrying_local_amount: fxSettlement.carryingLocalAmount,
          payment_local_amount: fxSettlement.paymentLocalAmount,
          realized_fx_difference: fxSettlement.realizedFxDifference,
          realized_fx_gain_amount: fxSettlement.realizedFxGainAmount,
          realized_fx_loss_amount: fxSettlement.realizedFxLossAmount,
          debit_account_id: dto.ledger_account_id,
          payment_mode: dto.payment_mode,
          fiscal_period_id: fiscalPeriodId,
          currency: localCurrency,
          exchange_rate: paymentFxRate,
          invoice_exchange_rate: fxSettlement.invoiceExchangeRate,
          payment_exchange_rate: paymentFxRate,
          foreign_currency: paymentCurrency !== localCurrency ? paymentCurrency : undefined,
          foreign_amount: paymentCurrency !== localCurrency ? amountForeign : undefined,
          narration: dto.narration || `Agent payment ${invoice.invoice_number}`,
          created_by: createdBy,
        } as PostingContext;

        const result = await this.eventPostingService.postEvent(
          AGENT_PAYMENT_EVENT_CODE,
          context,
          queryRunner,
        );

        if (result.status !== 'SUCCESS' || result.journalEntryId == null) {
          throw new BadRequestException(`Posting failed: ${JSON.stringify(result)}`);
        }

        await this.fxSettlementService.markPosted(fxSettlement.settlementId, result.journalEntryId, queryRunner);
        await this.agentPaymentRepository.finalizePosting(
          paymentId,
          result.journalEntryId,
          result.voucherNumber ?? '',
          queryRunner,
        );
        await this.agentPaymentRepository.recordWorkflowAudit(paymentId, {
          action: 'ACCOUNTING_POSTED',
          newStatus: 'PAYMENT_CREATED',
          performedBy: createdBy ?? dto.created_by ?? 1,
        }, queryRunner);

        await queryRunner.commitTransaction();

        await this.agentPaymentRepository.updatePaymentWaitingList(paymentWaitingId, {
          paymentStatus: fxSettlement.outstandingForeignAmount > 0 ? 'PARTIALLY_PAID' : 'PAID',
          status: fxSettlement.outstandingForeignAmount > 0 ? 'PARTIALLY_PAID' : 'PAID',
          paymentDate: invoiceDate,
        });

        return {
          success: true,
          message: 'Agent Payment posted successfully',
          payment_id: paymentId,
          journal_entry_id: result.journalEntryId,
          voucher_number: result.voucherNumber,
          posting_result: result,
        };
      }

      // International — record only, no journal / GL entries
      await this.agentPaymentRepository.updateApInvoiceState(paymentWaitingId, queryRunner);
      await queryRunner.commitTransaction();

      await this.agentPaymentRepository.updatePaymentWaitingStatus(
        paymentWaitingId,
        'PAYMENT_CREATED',
      );

      return {
        success: true,
        message:
          'International Agent Payment created. Generate bank slip, then confirm to post to ledger.',
        payment_id: paymentId,
        payment_status: 'PAYMENT_CREATED',
        is_posted: false,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async createInternationalPayment(
    paymentWaitingId: number,
    dto: CreateInternationalAgentPaymentDto,
    createdBy?: number,
  ) {
    const invoice = await this.agentPaymentRepository.findPaymentWaitingById(paymentWaitingId);
    if (!invoice) {
      throw new NotFoundException(`Agent Invoice ${paymentWaitingId} not found`);
    }

    const existing = await this.agentPaymentRepository.findExistingPayment(paymentWaitingId);
    if (existing) {
      return {
        success: false,
        message: 'Payment already exists',
        payment_id: existing.id,
        bank_slip_path: existing.bank_slip_path,
      };
    }

    const invoiceStateRows = await this.dataSource.query(
      `SELECT outstanding_amount FROM ap_invoice_state WHERE source_invoice_id = ? LIMIT 1`,
      [paymentWaitingId],
    );
    const currentOutstanding = invoiceStateRows?.[0]?.outstanding_amount;
    const amountForeign = Number(dto.amount ?? currentOutstanding ?? invoice.amount_need_to_pay ?? invoice.total_amount ?? 0);
    if (amountForeign <= 0) {
      throw new BadRequestException('Agent invoice has zero/negative outstanding amount');
    }
    if (currentOutstanding != null && amountForeign - Number(currentOutstanding) > 0.000001) {
      throw new BadRequestException(`Payment amount (${amountForeign}) exceeds agent invoice outstanding (${currentOutstanding}).`);
    }

    const paymentCurrency = String(await this.agentPaymentRepository.findCurrencyCode(
      invoice.forwarding_agent_key,
    )).trim().toUpperCase();
    const invoiceDate = invoice.invoice_date ? new Date(invoice.invoice_date) : new Date();
    const localCurrency = await this.resolveLocalCurrency(invoice.company_key);
    const paymentFxRate = await this.resolveFxRate(paymentCurrency, invoiceDate, localCurrency);
    if (paymentFxRate == null) {
      const dateStr = invoiceDate.toISOString().slice(0, 10);
      throw new BadRequestException(
        `Exchange rate not found for ${paymentCurrency} on ${dateStr}. ` +
          'Add the rate in Daily FX Rates before creating the payment.',
      );
    }
    const amountLocal = Math.round(amountForeign * paymentFxRate * 100) / 100;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let paymentId: number;
    try {
      paymentId = await this.agentPaymentRepository.createPayment(
        {
          payment_waiting_id: paymentWaitingId,
          agent_key: invoice.forwarding_agent_key,
          company_key: invoice.company_key,
          invoice_number: invoice.invoice_number,
          invoice_date: invoice.invoice_date,
          amount: amountForeign,
          payment_mode: dto.payment_mode,
          ledger_account_id: dto.ledger_account_id,
          bank_id: dto.bank_id,
          currency_code: paymentCurrency,
          exchange_rate: paymentFxRate,
          local_currency: localCurrency,
          local_amount: amountLocal,
          payment_status: 'PAYMENT_CREATED',
          created_by: createdBy ?? 1,
          is_posted: false,
        },
        queryRunner,
      );

      await this.agentPaymentRepository.initializeAgentPaymentWorkflow(
        paymentId,
        createdBy ?? 1,
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    // Synchronize Inventory immediately after the Accounts transaction commits.
    await this.agentPaymentRepository.updatePaymentWaitingList(paymentWaitingId, {
      paymentStatus: 'PAYMENT_CREATED',
    });

    // Bank slip generation is a best-effort follow-up — if it fails, the
    // payment remains PAYMENT_CREATED and can be retried later.
    // the payment still exists in PAYMENT_CREATED and the slip can be produced
    // later via POST /agent-payments/:paymentId/generate-bank-slip.
    let filepath: string;
    try {
      filepath = await this.generateAgentBankSlip(paymentId, dto.bank_id, invoice, amountForeign);
    } catch (error) {
      this.logger.error(
        `Auto bank-slip generation failed for international agent payment ${paymentId}`,
        error,
      );
      return {
        success: true,
        payment_id: paymentId,
        status: 'PAYMENT_CREATED',
        bank_slip_generated: false,
        message:
          'International Agent Payment created, but bank slip generation failed. Retry via Generate Bank Slip.',
      };
    }

    // saveBankSlip() already moved agent_payments.payment_status to
    // BANK_SLIP_GENERATED — keep payment_waiting_list in sync with it
    // (mirrors what the explicit generateBankSlip() endpoint does below).
    await this.agentPaymentRepository.recordWorkflowAudit(paymentId, {
      action: 'BANK_SLIP_GENERATED',
      newStatus: 'BANK_SLIP_GENERATED',
      performedBy: createdBy ?? 1,
    });
    await this.agentPaymentRepository.updatePaymentWaitingList(paymentWaitingId, {
      paymentStatus: 'BANK_SLIP_GENERATED',
    });

    return {
      success: true,
      payment_id: paymentId,
      status: 'BANK_SLIP_GENERATED',
      bank_slip_generated: true,
      bank_slip_path: filepath,
      bank_slip_url: `/api/v1/agent-payments/${paymentId}/bank-slip`,
      message: 'International Agent Payment Created Successfully',
    };
  }

  async markOvpSent(
    paymentId: number,
    dto: { sent_date: string; reference_number?: string; remarks?: string },
    document: { path: string; name: string } | undefined,
    userId = 1,
  ) {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    if (!['BANK_SLIP_GENERATED', 'OVP_SENT', 'BANK_REJECTED'].includes(String(payment.payment_status))) {
      throw new BadRequestException(`Send to Bank is available only after bank slip generation. Current status: ${payment.payment_status}`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.sent_date)) {
      throw new BadRequestException('Invalid sent date. Use YYYY-MM-DD.');
    }
    const sentDate = new Date(`${dto.sent_date}T00:00:00`);
    if (Number.isNaN(sentDate.getTime()) || dto.sent_date > new Date().toISOString().slice(0, 10)) {
      throw new BadRequestException('Sent date cannot be in the future.');
    }
    await this.agentPaymentRepository.markOvpSent(paymentId, {
      sentDate: dto.sent_date,
      referenceNumber: dto.reference_number?.trim() || null,
      remarks: dto.remarks?.trim() || null,
      documentPath: document?.path ?? null,
      documentName: document?.name ?? null,
      userId,
    });
    const selectedBank = payment.bank_id != null
      ? await this.agentPaymentRepository.findCompanyBankAccount(Number(payment.bank_id))
      : null;
    await this.agentPaymentRepository.updatePaymentWaitingList(payment.payment_waiting_id, {
      paymentStatus: 'OVP_SENT',
      sentToBank: selectedBank?.bank_name ?? undefined,
      sentToBankDate: dto.sent_date,
      remark: dto.remarks?.trim() || undefined,
    });
    return { success: true, payment_id: paymentId, bank_status: 'OVP_SENT', ovp_sent: true, ovp_sent_date: dto.sent_date, ovp_reference_no: dto.reference_number ?? null };
  }

  async uploadSwiftCopy(
    paymentId: number,
    file: { path: string; originalname?: string; mimetype?: string; size?: number },
    userId = 1,
  ) {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    if (!file?.path) throw new BadRequestException('SWIFT document is required.');

    const saved = await this.agentPaymentRepository.saveSwiftCopy(
      paymentId,
      Number(payment.payment_waiting_id),
      {
        storagePath: file.path,
        originalName: file.originalname ?? null,
        mimeType: file.mimetype ?? null,
        fileSize: file.size ?? null,
        uploadedBy: userId,
      },
    );

    await this.agentPaymentRepository.updatePaymentWaitingList(
      Number(payment.payment_waiting_id),
      {
        paymentStatus: String(payment.payment_status),
        swiftCopyId: String(saved.id),
        swiftCopyUpdatedDate: saved.uploadedAt,
      },
    );

    await this.agentPaymentRepository.recordWorkflowAudit(paymentId, {
      action: 'SWIFT_COPY_UPLOADED',
      newStatus: String(payment.payment_status),
      documentName: file.originalname ?? null,
      performedBy: userId,
    });

    return {
      success: true,
      payment_id: paymentId,
      swift_copy_id: String(saved.id),
      swift_copy_updated_date: saved.uploadedAt,
      version_no: saved.versionNo,
    };
  }

  async rejectBankSentPayment(paymentId: number, reason: string, userId = 1) {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    if (payment.payment_status !== 'OVP_SENT') {
      throw new BadRequestException(`Only payments marked Sent to Bank can be rejected. Current status: ${payment.payment_status}`);
    }
    const rejectionReason = String(reason ?? '').trim();
    if (!rejectionReason) throw new BadRequestException('Bank rejection reason is required.');
    if (rejectionReason.length > 255) throw new BadRequestException('Bank rejection reason cannot exceed 255 characters.');

    await this.agentPaymentRepository.rejectBankSentPayment(paymentId, rejectionReason, userId);
    await this.agentPaymentRepository.updatePaymentWaitingList(payment.payment_waiting_id, {
      paymentStatus: 'BANK_REJECTED',
      reason: rejectionReason,
    });
    return {
      success: true,
      payment_id: paymentId,
      payment_status: 'BANK_REJECTED',
      message: 'Bank submission rejected and waiting-list status synchronized.',
    };
  }

  async getPayments(paymentWaitingId?: number) {
    const filterId = paymentWaitingId != null ? Number(paymentWaitingId) : undefined;
    if (filterId != null && !Number.isNaN(filterId)) {
      return this.agentPaymentRepository.findPaymentsFiltered(filterId);
    }
    return this.agentPaymentRepository.findPaymentsFiltered();
  }

  async getPayment(paymentId: number) {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);
    return payment;
  }

  async checkPaymentExists(paymentWaitingId: number) {
    const payment = await this.agentPaymentRepository.findPaymentByWaitingId(paymentWaitingId);
    return { exists: !!payment, payment_id: payment?.id ?? null };
  }

  async generateBankSlip(paymentId: number) {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);

    if (payment.payment_status === 'BANK_SLIP_GENERATED') {
      return this.regenerateBankSlip(paymentId);
    }

    if (payment.payment_status !== 'PAYMENT_CREATED') {
      throw new BadRequestException(
        `Cannot generate slip. Current status: ${payment.payment_status}`,
      );
    }

    // FIX: Python's generate_bank_slip() never required a bank_id — it always
    // hardcoded bank_template='bcb'. bank_id is only ever populated by the
    // international-payment flow; domestic payments legitimately have none.
    // Previously this threw "Payment has no assigned bank." for any payment
    // without a bank_id, which incorrectly blocked domestic payments (and any
    // international payment whose bank wasn't set through the dedicated
    // international endpoint) from ever generating a slip.
    const invoice = { invoice_number: payment.invoice_number };
    const filepath = await this.generateAgentBankSlip(
      paymentId,
      payment.bank_id ?? null,
      invoice,
      Number(payment.amount ?? 0),
    );

    await this.agentPaymentRepository.recordWorkflowAudit(paymentId, {
      action: 'BANK_SLIP_GENERATED',
      newStatus: 'BANK_SLIP_GENERATED',
      performedBy: payment.created_by ?? 1,
    });
    await this.agentPaymentRepository.updatePaymentWaitingList(payment.payment_waiting_id, {
      paymentStatus: 'BANK_SLIP_GENERATED',
    });

    return { success: true, message: 'Bank slip generated successfully', bank_slip_path: filepath };
  }

  async downloadBankSlip(paymentId: number): Promise<StreamableFile> {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException('Payment not found');
    if (!payment.bank_slip_path) {
      throw new BadRequestException('Bank slip not generated yet');
    }

    const absolutePath = path.isAbsolute(payment.bank_slip_path)
      ? payment.bank_slip_path
      : path.resolve(process.cwd(), 'storage', payment.bank_slip_path);

    try {
      await fsp.access(absolutePath);
    } catch {
      throw new NotFoundException(`Bank Slip file is missing from storage: ${absolutePath}`);
    }

    const fileName = `Agent_Bank_Slip_${payment.invoice_number ?? payment.id}.pdf`;
    return new StreamableFile(fs.createReadStream(absolutePath), {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  async confirmPayment(
    paymentId: number,
    dto: ConfirmAgentPaymentDto,
    file: Express.Multer.File,
    userId: number,
  ) {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException('Payment not found');

    if (!['BANK_SLIP_GENERATED', 'OVP_SENT'].includes(String(payment.payment_status))) {
      throw new BadRequestException(
        `Cannot confirm payment. Current status: ${payment.payment_status}. Generate the bank slip and, if required, mark it as sent to bank first.`,
      );
    }
    if (payment.is_posted || payment.journal_entry_id) {
      throw new BadRequestException(`Payment is already posted. Existing journal entry: ${payment.journal_entry_id ?? 'N/A'}.`);
    }
    if (!payment.bank_slip_path) {
      throw new BadRequestException('Bank slip has not been generated for this payment.');
    }

    if (!file) {
      throw new BadRequestException('Payment proof file is required.');
    }

    if (!dto.utr_no?.trim() || !dto.transaction_no?.trim() || !dto.transaction_date) {
      throw new BadRequestException(
        'UTR number, transaction number and transaction date are required.',
      );
    }

    // Write proof to disk first (filesystem writes can't be part of the DB
    // transaction). If posting fails below, we clean this up in the catch.
    const uploadDir = path.resolve(process.cwd(), 'storage', 'payment-proofs');
    await fsp.mkdir(uploadDir, { recursive: true });
    const extension = path.extname(file.originalname);
    const filename = `PAYMENT_PROOF_${paymentId}_${Date.now()}${extension}`;
    const filepath = path.join(uploadDir, filename);
    await fsp.writeFile(filepath, file.buffer);
    const proofRelativePath = path.join('payment-proofs', filename);

    let fiscalPeriodId = payment.fiscal_period_id;
    if (fiscalPeriodId) {
      await this.fiscalPeriodService.validateFiscalPeriod(fiscalPeriodId);
    } else {
      const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();
      if (!period) throw new BadRequestException('No active fiscal period configured');
      fiscalPeriodId = period.id;
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let journalEntryId: number;
    let voucherNumber: string;
    let fxSettlement: Awaited<ReturnType<FxSettlementService['settle']>>;

    try {
      const transactionDate = new Date(dto.transaction_date);

      // Built entirely from the payment row saved at voucher-creation time —
      // no new inputs needed from the confirm step besides UTR/txn/proof.
      const amountForeign = Number(payment.amount ?? 0);
      const paymentCurrency = String(payment.currency_code || 'BIF').trim().toUpperCase();
      const localCurrency = await this.resolveLocalCurrency(payment.company_key);
      let paymentFxRate = dto.payment_rate != null ? Number(dto.payment_rate) : null;
      if (paymentFxRate == null || paymentFxRate <= 0) {
        paymentFxRate = await this.resolveFxRate(paymentCurrency, transactionDate, localCurrency);
      }
      if (paymentFxRate == null || paymentFxRate <= 0) {
        paymentFxRate = payment.exchange_rate != null ? Number(payment.exchange_rate) : null;
      }
      if (paymentFxRate == null) {
        const dateStr = transactionDate.toISOString().slice(0, 10);
        throw new BadRequestException(`Exchange rate not found for ${paymentCurrency} on ${dateStr}.`);
      }
      const amountLocal = Math.round(amountForeign * paymentFxRate * 100) / 100;
      const isForeignCurrency = paymentCurrency !== localCurrency.toUpperCase();
      const agentNameSnapshot = await this.agentPaymentRepository.findAgentName(Number(payment.agent_key));
      fxSettlement = await this.fxSettlementService.settle({
            transactionType: 'AGENT',
            paymentId: payment.id,
            invoiceId: payment.payment_waiting_id,
            partyId: payment.agent_key,
            partyName: agentNameSnapshot ?? (payment as any).agent_name ?? null,
            invoiceNumber: payment.invoice_number,
            invoiceDate: payment.invoice_date,
            paymentReference: dto.utr_no,
            transactionNumber: dto.transaction_no,
            proofPath: proofRelativePath,
            swiftReference: (payment as any).swift_reference ?? null,
            bankName: payment.bank_name,
            rateSource: dto.payment_rate != null ? 'USER_OVERRIDE' : 'TRANSACTION_DATE_OR_STORED_RATE',
            companyKey: payment.company_key,
            currency: paymentCurrency,
            localCurrency,
            foreignAmount: amountForeign,
            paymentRate: paymentFxRate,
            paymentDate: transactionDate,
            fiscalPeriodId,
            bankReference: dto.utr_no,
            paymentMode: payment.payment_mode,
            bankId: payment.bank_id,
            narration: dto.remarks || payment.narration,
            createdBy: userId,
          }, queryRunner);
      const carryingLocalAmount = fxSettlement?.carryingLocalAmount ?? amountLocal;
      const paymentLocalAmount = fxSettlement?.paymentLocalAmount ?? amountLocal;

      const context: PostingContext = {
        reference_type: 'AGENT_INVOICE',
        reference_id: payment.id,
        reference_no: payment.invoice_number,
        invoice_number: payment.invoice_number,
        date: transactionDate,
        payment_date: transactionDate,
        supplier_key: payment.agent_key,
        supplier_id: payment.agent_key,
        agent_key: payment.agent_key,
        company_key: payment.company_key ? String(payment.company_key) : undefined,
        company_id: Number(payment.company_key) || 1,
        amount: carryingLocalAmount,
        total_amount: carryingLocalAmount,
        net_amount: carryingLocalAmount,
        carrying_local_amount: carryingLocalAmount,
        payment_local_amount: paymentLocalAmount,
        realized_fx_difference: fxSettlement?.realizedFxDifference ?? 0,
        realized_fx_gain_amount: fxSettlement?.realizedFxGainAmount ?? 0,
        realized_fx_loss_amount: fxSettlement?.realizedFxLossAmount ?? 0,
        invoice_exchange_rate: fxSettlement.invoiceExchangeRate,
        payment_exchange_rate: paymentFxRate,
        debit_account_id: payment.ledger_account_id,
        bank_id: payment.bank_id ?? undefined,
        payment_mode: payment.payment_mode,
        fiscal_period_id: fiscalPeriodId,
        currency: localCurrency,
        exchange_rate: paymentFxRate,
        foreign_currency: isForeignCurrency ? paymentCurrency : undefined,
        foreign_amount: isForeignCurrency ? amountForeign : undefined,
        narration: dto.remarks || payment.narration || `Agent Payment - UTR ${dto.utr_no}`,
        created_by: userId,
      } as PostingContext;

      const result = await this.eventPostingService.postEvent(
        AGENT_PAYMENT_EVENT_CODE,
        context,
        queryRunner,
      );

      if (result.status !== 'SUCCESS' || result.journalEntryId == null) {
        throw new BadRequestException(`Posting failed: ${JSON.stringify(result)}`);
      }

      journalEntryId = result.journalEntryId;
      if (fxSettlement) {
        await this.fxSettlementService.markPosted(fxSettlement.settlementId, journalEntryId, queryRunner);
      }
      voucherNumber = result.voucherNumber ?? payment.voucher_number ?? '';

      await this.agentPaymentRepository.finalizePosting(
        paymentId,
        journalEntryId,
        voucherNumber,
        queryRunner,
      );

      await this.agentPaymentRepository.updateConfirmedPayment(
        {
          paymentId,
          utrNo: dto.utr_no,
          transactionNo: dto.transaction_no,
          transactionDate,
          proofPath: proofRelativePath,
          remarks: dto.remarks ?? '',
          userId,
          localCurrency,
          localAmount: amountLocal,
          exchangeRate: paymentFxRate,
        },
        queryRunner,
      );
      await this.agentPaymentRepository.recordWorkflowAudit(paymentId, {
        action: 'PAYMENT_CONFIRMED',
        newStatus: 'PAID',
        referenceNo: dto.utr_no,
        remarks: dto.remarks ?? '',
        performedBy: userId,
      }, queryRunner);

      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      await fsp.unlink(filepath).catch(() => {});
      throw error;
    } finally {
      await queryRunner.release();
    }

    // Inventory DB is a separate connection outside the accounts-DB
    // transaction — only touch it after the accounts-DB commit succeeds.
    await this.agentPaymentRepository.updatePaymentWaitingList(payment.payment_waiting_id, {
      paymentStatus: fxSettlement.outstandingForeignAmount > 0 ? 'PARTIALLY_PAID' : 'PAID',
      status: fxSettlement.outstandingForeignAmount > 0 ? 'PARTIALLY_PAID' : 'PAID',
      paymentDate: new Date(dto.transaction_date),
      remark: dto.remarks?.trim() || undefined,
    });

    return {
      success: true,
      message: 'Payment confirmed and posted to ledger successfully',
      payment_id: paymentId,
      journal_entry_id: journalEntryId,
      voucher_number: voucherNumber,
      payment_status: 'PAID',
      fx_settlement: {
        carrying_local_amount: fxSettlement.carryingLocalAmount,
        payment_local_amount: fxSettlement.paymentLocalAmount,
        realized_fx_difference: fxSettlement.realizedFxDifference,
        realized_fx_type: fxSettlement.realizedFxType,
        outstanding_foreign_amount: fxSettlement.outstandingForeignAmount,
      },
    };
  }

  /**
   * Renders the Agent Payment voucher PDF (journal lines + header) and saves
   * a permanent copy, mirroring the Python service's behaviour. Built here
   * directly with pdfkit — the same underlying library PdfService wraps —
   * because no shared "voucher PDF" service exists yet for anything besides
   * bank slips. If Agent Invoice vouchers need identical layout later, this
   * is the extraction point into a real shared service.
   */
  async generatePaymentVoucherPdf(paymentId: number): Promise<StreamableFile> {
    const payment =
      (await this.agentPaymentRepository.findPaymentById(paymentId)) ??
      (await this.agentPaymentRepository.findPaymentByWaitingId(paymentId));

    if (!payment) {
      throw new NotFoundException(`Payment with id or waiting_id ${paymentId} not found`);
    }

    const journalLines = payment.journal_entry_id
      ? await this.agentPaymentRepository.findJournalLines(payment.journal_entry_id)
      : [];

    const pdfBuffer = await this.renderVoucherPdf(payment, journalLines);

    await fsp.mkdir(this.voucherStorageDir, { recursive: true });
    const savedFilename = `AGENT_PAYMENT_${payment.voucher_number ?? payment.id}_${Date.now()}.pdf`;
    await fsp.writeFile(path.join(this.voucherStorageDir, savedFilename), pdfBuffer);

    const fileName = `Agent_Payment_Voucher_${payment.voucher_number ?? payment.id}.pdf`;
    return new StreamableFile(pdfBuffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  async regenerateBankSlip(paymentId: number) {
    const payment = await this.agentPaymentRepository.findPaymentById(paymentId);
    if (!payment) throw new NotFoundException(`Payment ${paymentId} not found`);

    if (!['BANK_SLIP_GENERATED', 'PAYMENT_CREATED'].includes(payment.payment_status)) {
      throw new BadRequestException(
        `Cannot regenerate slip. Current status: ${payment.payment_status}`,
      );
    }

    if (payment.bank_slip_path) {
      const oldAbsolutePath = path.isAbsolute(payment.bank_slip_path)
        ? payment.bank_slip_path
        : path.resolve(process.cwd(), 'storage', payment.bank_slip_path);
      await fsp.unlink(oldAbsolutePath).catch((err) => {
        if (err?.code !== 'ENOENT') {
          this.logger.warn(`Could not remove old agent bank slip file: ${oldAbsolutePath}`, err);
        }
      });
    }

    const invoice = { invoice_number: payment.invoice_number };
    const filepath = await this.generateAgentBankSlip(
      paymentId,
      payment.bank_id ?? null,
      invoice,
      Number(payment.amount ?? 0),
    );

    await this.agentPaymentRepository.recordWorkflowAudit(paymentId, {
      action: 'BANK_SLIP_REGENERATED',
      newStatus: 'BANK_SLIP_GENERATED',
      performedBy: payment.created_by ?? 1,
    });
    await this.agentPaymentRepository.updatePaymentWaitingList(payment.payment_waiting_id, {
      paymentStatus: 'BANK_SLIP_GENERATED',
    });

    return { success: true, message: 'Bank slip regenerated successfully', bank_slip_path: filepath };
  }

  private renderVoucherPdf(payment: any, journalLines: any[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(16).text('Agent Payment Voucher', { align: 'center' });
      doc.moveDown();

      doc.fontSize(10);
      doc.text(`Voucher No: ${payment.voucher_number ?? '-'}`);
      doc.text(`Invoice No: ${payment.invoice_number ?? '-'}`);
      doc.text(`Payment Date: ${new Date(payment.invoice_date ?? Date.now()).toLocaleDateString('en-GB')}`);
      doc.text(`Currency: ${payment.currency_code ?? '-'}`);
      doc.text(`Amount: ${Number(payment.amount ?? 0).toFixed(2)}`);
      if (payment.narration) {
        doc.text(`Narration: ${payment.narration}`);
      }
      doc.moveDown();

      doc.fontSize(12).text('Journal Lines', { underline: true });
      doc.moveDown(0.5);

      const colX = { code: 40, name: 130, debit: 300, credit: 370, desc: 440 };
      doc.fontSize(9);
      doc.text('Code', colX.code, doc.y, { continued: true });
      doc.text('Account', colX.name, doc.y, { continued: true });
      doc.text('Debit', colX.debit, doc.y, { continued: true });
      doc.text('Credit', colX.credit, doc.y, { continued: true });
      doc.text('Description', colX.desc, doc.y);
      doc.moveDown(0.3);

      for (const line of journalLines) {
        const y = doc.y;
        doc.text(String(line.code ?? ''), colX.code, y, { width: 85 });
        doc.text(String(line.name ?? ''), colX.name, y, { width: 165 });
        doc.text(Number(line.debit ?? 0).toFixed(2), colX.debit, y, { width: 65 });
        doc.text(Number(line.credit ?? 0).toFixed(2), colX.credit, y, { width: 65 });
        doc.text(String(line.line_description ?? ''), colX.desc, y, { width: 115 });
        doc.moveDown(0.5);
      }

      doc.end();
    });
  }

  /**
   * Resolve bank-slip template without hardcoding a UID.
   * 1) Assigned template for bank_id (if present)
  * 2) Else first configured template from bank_slip_templates
   *
   * bankId is nullable: domestic payments never carry a bank_id (mirroring
   * Python, where generate_bank_slip() always hardcoded bank_template='bcb'
   * regardless of any bank assignment). When null, we skip the
   * template-assignment lookup entirely and fall back to the first active
   * template — no hardcoded 'BCB' UID — so template selection stays
   * data-driven rather than tied to one bank's code.
   */
  private async resolveBankSlipTemplateUid(bankId: number | null): Promise<string> {
    if (bankId != null) {
      const assigned = await this.bankSlipTemplateRepository.findAssignedTemplate(bankId);
      if (assigned?.template_uid) {
        return String(assigned.template_uid);
      }
    }

    // Fallback: first configured template (no hardcoded BCB / default UID)
    const rows = await this.dataSource.query(
      `
      SELECT template_uid
      FROM bank_slip_templates
      ORDER BY id ASC
      LIMIT 1
      `,
    );

    const uid = rows?.[0]?.template_uid;
    if (!uid) {
      throw new BadRequestException(
        bankId != null
          ? `No bank slip template assigned for bank_id=${bankId}, and no template is configured.`
          : 'No bank slip template configured. Assign a template to a bank or add one to bank_slip_templates.',
      );
    }

    return String(uid);
  }

  /**
   * Builds the bank slip for an Agent Payment using the same generic
   * primitives BankSlipGeneratorService uses internally (BankSlipFactory +
   * PdfService + BankSlipTemplateRepository). BankSlipGeneratorService itself
   * isn't reused directly because it's wired to AP's payment/purchase
   * repositories and reads from the ap_payment table, not agent_payments.
   *
   * bankId is nullable: domestic payments never carry a bank_id (mirroring
   * Python, where generate_bank_slip() always hardcoded bank_template='bcb'
   * regardless of any bank assignment). When null, we skip the
   * company-bank lookup — which requires a real bank_id — and fall back to
   * placeholder sender details, exactly as Python did; the template itself
   * still comes from resolveBankSlipTemplateUid()'s dynamic default.
   */
  private async generateAgentBankSlip(
    paymentId: number,
    bankId: number | null,
    invoice: { invoice_number?: string },
    amount: number,
  ): Promise<string> {
    const templateUid = await this.resolveBankSlipTemplateUid(bankId);
    const template = this.bankSlipFactory.getTemplate(templateUid);

    let companyBank: any = null;
    if (bankId != null) {
      companyBank = await this.agentPaymentRepository.findCompanyBankAccount(bankId);
    }

    const paymentRow = await this.agentPaymentRepository.findPaymentById(paymentId);
    const agentDetails = await this.agentPaymentRepository.findAgentBankDetails(
      paymentRow.agent_key,
    );

    const currency = paymentRow?.currency_code || 'BIF';

    const slipData: SlipData = {
      beneficiary_name: agentDetails?.name ?? 'N/A',
      beneficiary_address: agentDetails?.address ?? '',
      beneficiary_bank: agentDetails?.bank_name ?? '',
      swift_bic: agentDetails?.swift_code ?? '',
      account_iban: agentDetails?.iban_code || agentDetails?.account_number || '',
      amount_figures: amount.toFixed(2),
      amount_letters: numberToWords(amount, currency),
      currency,
      sender_name: companyBank?.company_name ?? 'ALCHEM LTD',
      sender_address: companyBank?.company_address ?? '',
      sender_account: companyBank?.account_number ?? '',
      motif: `Agent Invoice Payment - ${invoice.invoice_number}`,
      date: new Date().toLocaleDateString('en-GB'),
    };

    let pdfBuffer: Buffer;
    try {
      pdfBuffer = await this.pdfService.renderSlip(template, slipData);
    } catch (error) {
      this.logger.error(`Bank slip render failed for agent payment ${paymentId}`, error);
      throw new BadRequestException('Unable to generate bank slip PDF');
    }

    await fsp.mkdir(this.slipStorageDir, { recursive: true });
    const fileName = `AGENT_BANK_SLIP_${paymentId}_${Date.now()}.pdf`;
    await fsp.writeFile(path.join(this.slipStorageDir, fileName), pdfBuffer);

    const relativePath = path.join('agent-bank-slips', fileName);
    await this.agentPaymentRepository.saveBankSlip(paymentId, relativePath);
    return relativePath;
  }

  private async resolveLocalCurrency(companyKey?: number | string | null): Promise<string> {
    try {
      // Prefer your existing ApSyncRepository / CompanyService if injected
      const rows = await this.dataSource.query(
        `SELECT default_currency FROM company_fiscal_settings ORDER BY id ASC LIMIT 1`,
      );
      // Or company profile — adapt to whatever you already use in AP
      const code = rows?.[0]?.default_currency;
      if (code && String(code).trim()) return String(code).trim().toUpperCase();
    } catch {
      /* fall through */
    }
    return 'BIF';
  }

  private async resolveFxRate(
    currencyCode: string,
    rateDate: Date,
    localCurrency: string,
    companyKey?: number,
  ): Promise<number | null> {
    const code = (currencyCode || localCurrency).toUpperCase();
    if (code === localCurrency.toUpperCase()) return 1;

    const dateStr =
      rateDate instanceof Date
        ? rateDate.toISOString().slice(0, 10)
        : String(rateDate).substring(0, 10);

    const userDb =
      process.env.USER_DB_NAME?.trim() ||
      process.env.USER_SERVICE_DB_NAME?.trim() ||
      'alchem_user_service';
    const exact = await this.inventoryDataSource.query(
      `
      SELECT COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${userDb}\`.currency_master cm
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

    const fallback = await this.inventoryDataSource.query(
      `
      SELECT COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${userDb}\`.currency_master cm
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
