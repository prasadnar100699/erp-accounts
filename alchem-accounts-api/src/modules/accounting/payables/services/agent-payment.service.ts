// src/modules/accounting/expenses/services/agent-payment.service.ts
import { Injectable, BadRequestException, NotFoundException, Logger, StreamableFile } from '@nestjs/common';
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

import { BankSlipFactory } from '../../bank-slip/factory/bank-slip.factory';
import { PdfService } from '../../bank-slip/services/pdf.service';
import { BankSlipTemplateRepository } from '../../bank-slip/repositories/bank-slip-template.repository';
import { SlipData } from '../../bank-slip/interfaces/slip-data.interface';
import { numberToWords } from '../../bank-slip/utils/number-to-words';

import { CreateAgentPaymentDto } from '../dto/agent/create-agent-payment.dto';
import { CreateInternationalAgentPaymentDto } from '../dto/agent/create-international-agent-payment.dto';
import { ConfirmAgentPaymentDto } from '../dto/agent/confirm-agent-payment.dto';

const AGENT_PAYMENT_EVENT_CODE = 'AP_AGENT_EXPENSE_PAYMENT';

// Python's generate_bank_slip() always hardcoded bank_template='bcb' and
// never required a bank_id. bank_id is only ever populated by the
// international-payment flow; domestic payments legitimately have none.
const DEFAULT_BANK_SLIP_TEMPLATE_UID = 'BCB';

@Injectable()
export class AgentPaymentService {
  private readonly logger = new Logger(AgentPaymentService.name);
  private readonly slipStorageDir = path.resolve(process.cwd(), 'storage', 'agent-bank-slips');
  private readonly voucherStorageDir = path.resolve(process.cwd(), 'storage', 'agent-payment-receipt');

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly agentPaymentRepository: AgentPaymentRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly bankSlipFactory: BankSlipFactory,
    private readonly pdfService: PdfService,
    private readonly bankSlipTemplateRepository: BankSlipTemplateRepository,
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

    const amount = Number(invoice.total_amount ?? invoice.amount_need_to_pay ?? 0);
    const currencyCode = await this.agentPaymentRepository.findCurrencyCode(
      invoice.forwarding_agent_key,
    );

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
          amount,
          payment_mode: dto.payment_mode,
          ledger_account_id: dto.ledger_account_id,
          reference_no: dto.reference_no,
          narration: dto.narration,
          fiscal_period_id: fiscalPeriodId,
          currency_code: isInternational ? (currencyCode || 'BIF') : currencyCode,
          exchange_rate: 1,
          payment_status: 'PAYMENT_CREATED',
          created_by: createdBy ?? dto.created_by ?? 1,
          is_posted: false,
        },
        queryRunner,
      );

      // ── Domestic: post to GL immediately ──────────────────────────────
      // ── International: defer posting until confirmPayment() ───────────
      if (!isInternational) {
        const context: PostingContext = {
          reference_type: 'AGENT_INVOICE',
          reference_id: paymentId,
          reference_no: invoice.invoice_number,
          invoice_number: invoice.invoice_number,
          date: invoice.invoice_date,
          payment_date: invoice.invoice_date,
          supplier_key: invoice.forwarding_agent_key,
          supplier_id: invoice.forwarding_agent_key,
          agent_key: invoice.forwarding_agent_key,
          company_key: invoice.company_key ? String(invoice.company_key) : undefined,
          amount,
          total_amount: amount,
          net_amount: amount,
          debit_account_id: dto.ledger_account_id,
          payment_mode: dto.payment_mode,
          fiscal_period_id: fiscalPeriodId,
          currency: currencyCode,
          exchange_rate: 1,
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

        await this.agentPaymentRepository.finalizePosting(
          paymentId,
          result.journalEntryId,
          result.voucherNumber ?? '',
          queryRunner,
        );
        await this.agentPaymentRepository.updateApInvoiceState(paymentWaitingId, queryRunner);

        await queryRunner.commitTransaction();

        await this.agentPaymentRepository.updatePaymentWaitingStatus(
          paymentWaitingId,
          'PAYMENT_CREATED',
        );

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

    const amount = Number(invoice.total_amount ?? invoice.amount_need_to_pay ?? 0);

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
          amount,
          payment_mode: dto.payment_mode,
          ledger_account_id: dto.ledger_account_id,
          bank_id: dto.bank_id,
          currency_code: 'BIF',
          exchange_rate: 1,
          payment_status: 'PAYMENT_CREATED',
          created_by: createdBy ?? 1,
          is_posted: false,
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    // Payment voucher is already committed at this point. Bank slip generation
    // is a best-effort follow-up — if it fails, don't fail the whole request;
    // the payment still exists in PAYMENT_CREATED and the slip can be produced
    // later via POST /agent-payments/:paymentId/generate-bank-slip.
    let filepath: string;
    try {
      filepath = await this.generateAgentBankSlip(paymentId, dto.bank_id, invoice, amount);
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
    await this.agentPaymentRepository.updatePaymentWaitingStatus(
      paymentWaitingId,
      'BANK_SLIP_GENERATED',
    );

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

    await this.agentPaymentRepository.updatePaymentWaitingStatus(
      payment.payment_waiting_id,
      'BANK_SLIP_GENERATED',
    );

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

    if (payment.payment_status !== 'BANK_SLIP_GENERATED') {
      throw new BadRequestException(
        `Cannot confirm payment. Current status: ${payment.payment_status}. Generate and download the bank slip first.`,
      );
    }

    if (!file) {
      throw new BadRequestException('Payment proof file is required.');
    }

    if (!dto.utr_no?.trim() || !dto.transaction_no?.trim() || !dto.transaction_date) {
      throw new BadRequestException('UTR number, transaction number and transaction date are required.');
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

    try {
      const transactionDate = new Date(dto.transaction_date);

      // Built entirely from the payment row saved at voucher-creation time —
      // no new inputs needed from the confirm step besides UTR/txn/proof.
      const context: PostingContext = {
        reference_type: 'AGENT_INVOICE',   // ← same fix for the confirm path

        reference_id: payment.id,
        reference_no: payment.invoice_number,
        invoice_number: payment.invoice_number,
        date: transactionDate,
        payment_date: transactionDate,
        supplier_key: payment.agent_key,
        supplier_id: payment.agent_key,
        agent_key: payment.agent_key,
        company_key: payment.company_key ? String(payment.company_key) : undefined,
        amount: Number(payment.amount ?? 0),
        total_amount: Number(payment.amount ?? 0),
        net_amount: Number(payment.amount ?? 0),
        debit_account_id: payment.ledger_account_id,
        bank_id: payment.bank_id ?? undefined,
        payment_mode: payment.payment_mode,
        fiscal_period_id: fiscalPeriodId,
        currency: payment.currency_code,
        exchange_rate: Number(payment.exchange_rate ?? 1),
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
      voucherNumber = result.voucherNumber ?? payment.voucher_number ?? '';

      await this.agentPaymentRepository.finalizePosting(paymentId, journalEntryId, voucherNumber, queryRunner);

      await this.agentPaymentRepository.updateConfirmedPayment(
        {
          paymentId,
          utrNo: dto.utr_no,
          transactionNo: dto.transaction_no,
          transactionDate,
          proofPath: proofRelativePath,
          remarks: dto.remarks ?? '',
          userId,
        },
        queryRunner,
      );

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
    await this.agentPaymentRepository.updatePaymentWaitingStatus(payment.payment_waiting_id, 'PAID');

    return {
      success: true,
      message: 'Payment confirmed and posted to ledger successfully',
      payment_id: paymentId,
      journal_entry_id: journalEntryId,
      voucher_number: voucherNumber,
      payment_status: 'PAID',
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

    await this.agentPaymentRepository.updatePaymentWaitingStatus(
      payment.payment_waiting_id,
      'BANK_SLIP_GENERATED',
    );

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
   * Builds the bank slip for an Agent Payment using the same generic
   * primitives BankSlipGeneratorService uses internally (BankSlipFactory +
   * PdfService + BankSlipTemplateRepository). BankSlipGeneratorService itself
   * isn't reused directly because it's wired to AP's payment/purchase
   * repositories and reads from the ap_payment table, not agent_payments.
   *
   * bankId is nullable: domestic payments never carry a bank_id (mirroring
   * Python, where generate_bank_slip() always hardcoded bank_template='bcb'
   * regardless of any bank assignment). When null, we skip the
   * template-assignment lookup and company-bank lookup — both of which
   * require a real bank_id — and fall back to the default template with
   * placeholder sender details, exactly as Python did.
   */
  private async generateAgentBankSlip(
    paymentId: number,
    bankId: number | null,
    invoice: { invoice_number?: string },
    amount: number,
  ): Promise<string> {
    let templateUid = DEFAULT_BANK_SLIP_TEMPLATE_UID;
    let companyBank: any = null;

    if (bankId != null) {
      const templateRecord = await this.bankSlipTemplateRepository.findAssignedTemplate(bankId);
      if (templateRecord) {
        templateUid = templateRecord.template_uid;
      }
      companyBank = await this.agentPaymentRepository.findCompanyBankAccount(bankId);
    }

    const template = this.bankSlipFactory.getTemplate(templateUid);

    const paymentRow = await this.agentPaymentRepository.findPaymentById(paymentId);
    const agentDetails = await this.agentPaymentRepository.findAgentBankDetails(
      paymentRow.agent_key,
    );

    const slipData: SlipData = {
      beneficiary_name: agentDetails?.name ?? 'N/A',
      beneficiary_address: agentDetails?.address ?? '',
      beneficiary_bank: agentDetails?.bank_name ?? '',
      swift_bic: agentDetails?.swift_code ?? '',
      account_iban: agentDetails?.iban_code || agentDetails?.account_number || '',
      amount_figures: amount.toFixed(2),
      amount_letters: numberToWords(amount, 'BIF'),
      currency: 'BIF',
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
}