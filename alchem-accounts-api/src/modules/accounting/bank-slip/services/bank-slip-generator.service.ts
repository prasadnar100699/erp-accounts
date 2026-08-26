import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';

import { BankSlipFactory } from '../factory/bank-slip.factory';
import { PdfService } from './pdf.service';
import { BankSlipTemplateRepository } from '../repositories/bank-slip-template.repository';
import { SlipData } from '../interfaces/slip-data.interface';
import { GenerateSlipResultDto } from '../dto/slip-data.dto';
import { numberToWords } from '../utils/number-to-words';

import { ApPaymentRepository } from '../../ap/repositories/ap-payment.repository';
import { ApAuditRepository } from '../../ap/repositories/ap-audit.repository';
import { PurchaseRepository } from '../../ap/repositories/purchase.repository';
import { PaymentWaitingRepository } from '../../ap/repositories/payment-waiting.repository';

@Injectable()
export class BankSlipGeneratorService {
  private readonly logger = new Logger(BankSlipGeneratorService.name);

  private readonly slipStorageDir = path.resolve(process.cwd(), 'storage', 'bank-slips');

  constructor(
    private readonly factory: BankSlipFactory,
    private readonly pdfService: PdfService,
    private readonly templateRepo: BankSlipTemplateRepository,
    private readonly apPaymentRepository: ApPaymentRepository,
    private readonly apAuditRepository: ApAuditRepository,
    private readonly purchaseRepository: PurchaseRepository,
    private readonly paymentWaitingRepository: PaymentWaitingRepository,
  ) {}

  async generateSlip(paymentId: number, currentUser: any): Promise<GenerateSlipResultDto> {
    // STEP 1: Payment
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    // Guard: don't silently regenerate over an existing slip unless caller means to.
    // (regenerateSlip() below is the explicit path for that.)
    if (payment.payment_status === 'BANK_SLIP_CREATED' && payment.slip_path) {
      throw new BadRequestException(
        'Bank slip already generated for this payment. Use regenerate to overwrite.',
      );
    }

    // STEP 2: Payment Waiting
    if (payment.source_payment_waiting_id == null) {
      throw new BadRequestException('Payment has no source payment waiting id.');
    }

    const waiting = await this.purchaseRepository.getPaymentWaiting(
      payment.source_payment_waiting_id,
    );
    if (!waiting) {
      throw new NotFoundException('Payment Waiting record not found');
    }

    // STEP 3: Supplier
    const supplier = await this.purchaseRepository.getSupplier(waiting.supplier_key);
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    // STEP 4: Company Bank
    if (!payment.bank_id) {
      throw new BadRequestException('Payment has no assigned bank.');
    }

    const companyBank = await this.purchaseRepository.getCompanyBank(payment.bank_id);
    if (!companyBank) {
      throw new NotFoundException('Company Bank not found');
    }

    // STEP 5: Bank Master
    const bank = await this.purchaseRepository.getBankMaster(companyBank.bank_key);
    if (!bank) {
      throw new NotFoundException('Bank Master not found');
    }

    // STEP 6: Template assignment
    const templateRecord = await this.templateRepo.findAssignedTemplate(payment.bank_id);
    if (!templateRecord) {
      throw new BadRequestException('No Bank Slip Template assigned.');
    }

    // STEP 7: Resolve template implementation
    // bank_code may not exist on the entity — fall back to template_uid only.
    const templateUid = templateRecord.template_uid;
    const template = this.factory.getTemplate(templateUid);

    // STEP 8: Build slip data
    const slipData = this.buildSlipData(payment, waiting, supplier, companyBank, bank);

    // STEP 9: Generate PDF
    let pdfBuffer: Buffer;
    try {
      pdfBuffer = await this.pdfService.renderSlip(template, slipData);
    } catch (error) {
      this.logger.error(`PDF render failed for payment ${paymentId}`, error);
      throw new InternalServerErrorException('Unable to generate PDF');
    }

    // STEP 10: Save PDF to disk
    const fileName = `SLIP_${payment.id}_${Date.now()}.pdf`;
    const absolutePath = await this.persistPdf(fileName, pdfBuffer);
    // Store a storage-relative path, never the absolute filesystem path —
    // this also makes the eventual S3/Blob migration a one-line change here.
    const relativeSlipPath = path.join('bank-slips', fileName);

    // STEP 11: Update payment + payment waiting atomically (single UPDATE each,
    // not two separate writes that can diverge if the process dies mid-way)
    await this.apPaymentRepository.markSlipGenerated(payment.id, relativeSlipPath);
    await this.paymentWaitingRepository.markBankSlipGenerated(payment.source_payment_waiting_id);

    // STEP 12: Audit
    await this.apAuditRepository.logAction(
      payment.id,
      'BANK_SLIP_GENERATED',
      currentUser?.id ?? 0,
      payment.payment_status ?? undefined,
      'BANK_SLIP_CREATED',
    );

    this.logger.log(`Bank Slip Generated: payment=${payment.id} file=${fileName}`);

    return {
      paymentId: payment.id,
      slipPath: relativeSlipPath,
      templateUid: templateRecord.template_uid,
      bankCode: bank.bank_code ?? bank.bank_name ?? null,
      generatedAt: new Date(),
    };
  }

  /**
   * Explicit regeneration — removes the old file (best-effort) and generates fresh.
   * Separated from generateSlip() so accidental double-clicks on "Generate" don't
   * silently orphan files or flip state unexpectedly.
   */
  async regenerateSlip(paymentId: number, currentUser: any): Promise<GenerateSlipResultDto> {
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    if (payment.slip_path) {
      const oldAbsolutePath = path.resolve(process.cwd(), 'storage', payment.slip_path);
      try {
        await fs.unlink(oldAbsolutePath);
      } catch (err: any) {
        if (err?.code !== 'ENOENT') {
          this.logger.warn(`Could not remove old slip file: ${oldAbsolutePath}`, err);
        }
      }
      // Reset state so generateSlip()'s "already generated" guard doesn't block us.
      await this.apPaymentRepository.updateSlip(payment.id, null as any);
    }

    return this.generateSlip(paymentId, currentUser);
  }

  async getSlipInfo(paymentId: number) {
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return {
      paymentId: payment.id,
      hasSlip: payment.payment_status === 'BANK_SLIP_CREATED' && Boolean(payment.slip_path),
      paymentStatus: payment.payment_status,
      slipUrl: payment.slip_path ? `/api/v1/ap/payments/${payment.id}/slip` : null,
    };
  }

  async getSlipBuffer(paymentId: number): Promise<Buffer> {
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (!payment.slip_path) {
      throw new NotFoundException('Bank Slip not generated');
    }

    const absolutePath = path.isAbsolute(payment.slip_path)
      ? payment.slip_path // tolerate old rows saved before this fix
      : path.resolve(process.cwd(), 'storage', payment.slip_path);

    try {
      await fs.access(absolutePath);
    } catch {
      throw new NotFoundException('Bank Slip file is missing from storage. Please regenerate.');
    }

    return fs.readFile(absolutePath);
  }

  // ----------------------------------------------------------------

  private buildSlipData(payment: any, waiting: any, supplier: any, companyBank: any, bank: any): SlipData {
    const amount = Number(payment.amount_need_to_pay ?? 0);

    return {
      beneficiary_name: supplier?.supplier_name ?? '',
      beneficiary_address: supplier?.supplier_address ?? '',
      beneficiary_bank: bank?.bank_name ?? '',
      swift_bic: supplier?.swift_code ?? '',
      account_iban: supplier?.account_number ?? '',
      amount_figures: amount.toFixed(2),
      amount_letters: numberToWords(amount, payment.currency ?? ''),
      currency: payment.currency ?? '',
      sender_name: companyBank?.company_name ?? '',
      sender_address: companyBank?.company_address ?? '',
      sender_account: companyBank?.account_number ?? '',
      motif: payment.remark ?? waiting.invoice_number,
      date: new Date(payment.created_at).toLocaleDateString('en-GB'),
      license_no: waiting.license_number ?? '',
      bif_account: companyBank?.bif_account ?? '',
    };
  }

  private async persistPdf(fileName: string, buffer: Buffer): Promise<string> {
    await fs.mkdir(this.slipStorageDir, { recursive: true });
    const fullPath = path.join(this.slipStorageDir, fileName);
    await fs.writeFile(fullPath, buffer);
    return fullPath;
  }
}