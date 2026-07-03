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

import { ApPaymentRepository } from '../../ap/repositories/ap-payment.repository';
import { ApAuditRepository } from '../../ap/repositories/ap-audit.repository';
import { PurchaseRepository } from '../../ap/repositories/purchase.repository';

@Injectable()
export class BankSlipGeneratorService {
  private readonly logger = new Logger(
    BankSlipGeneratorService.name,
  );

  private readonly slipStorageDir = path.resolve(
    process.cwd(),
    'storage',
    'bank-slips',
  );

  constructor(
    private readonly factory: BankSlipFactory,
    private readonly pdfService: PdfService,
    private readonly templateRepo: BankSlipTemplateRepository,
    private readonly apPaymentRepository: ApPaymentRepository,
    private readonly apAuditRepository: ApAuditRepository,
    private readonly purchaseRepository: PurchaseRepository,
  ) {}

  async generateSlip(
    paymentId: number,
    currentUser: any,
  ): Promise<GenerateSlipResultDto> {
    // ------------------------------------------------------------
    // STEP 1 : Payment
    // ------------------------------------------------------------

    const payment =
      await this.apPaymentRepository.findById(paymentId);

    if (!payment) {
      throw new NotFoundException(
        `Payment ${paymentId} not found`,
      );
    }

    // ------------------------------------------------------------
    // STEP 2 : Payment Waiting
    // ------------------------------------------------------------

    if (payment.source_payment_waiting_id == null) {
      throw new BadRequestException(
        'Payment has no source payment waiting id.',
      );
    }

    const waiting =
      await this.purchaseRepository.getPaymentWaiting(
        payment.source_payment_waiting_id,
      );

    if (!waiting) {
      throw new NotFoundException(
        'Payment Waiting record not found',
      );
    }

    // ------------------------------------------------------------
    // STEP 3 : Supplier
    // ------------------------------------------------------------

    const supplier =
      await this.purchaseRepository.getSupplier(
        waiting.supplier_key,
      );

    if (!supplier) {
      throw new NotFoundException(
        'Supplier not found',
      );
    }

    // ------------------------------------------------------------
    // STEP 4 : Company Bank
    // ------------------------------------------------------------

    if (!payment.bank_id) {
      throw new BadRequestException(
        'Payment has no assigned bank.',
      );
    }

    const companyBank =
      await this.purchaseRepository.getCompanyBank(
        payment.bank_id,
      );

    if (!companyBank) {
      throw new NotFoundException(
        'Company Bank not found',
      );
    }

    // ------------------------------------------------------------
    // STEP 5 : Bank Master
    // ------------------------------------------------------------

    const bank =
      await this.purchaseRepository.getBankMaster(
        payment.bank_id,
      );

    if (!bank) {
      throw new NotFoundException(
        'Bank Master not found',
      );
    }

    // ------------------------------------------------------------
    // STEP 6 : Template
    // ------------------------------------------------------------

    const templateRecord =
      await this.templateRepo.findAssignedTemplate(
        payment.bank_id,
      );

    if (!templateRecord) {
      throw new BadRequestException(
        'No Bank Slip Template assigned.',
      );
    }

    // ------------------------------------------------------------
    // STEP 7 : Resolve Template
    // ------------------------------------------------------------

    const templateUid =
      templateRecord.bank_code ||
      templateRecord.template_uid;

    const template =
      this.factory.getTemplate(
        templateUid,
      );

    // ------------------------------------------------------------
    // STEP 8 : Build Data
    // ------------------------------------------------------------

    const slipData =
      this.buildSlipData(
        payment,
        waiting,
        supplier,
        companyBank,
        bank,
      );

    // ------------------------------------------------------------
    // STEP 9 : Generate PDF
    // ------------------------------------------------------------

    let pdfBuffer: Buffer;

    try {
      pdfBuffer =
        await this.pdfService.renderSlip(
          template,
          slipData,
        );
    } catch (error) {
      this.logger.error(error);

      throw new InternalServerErrorException(
        'Unable to generate PDF',
      );
    }

    // ------------------------------------------------------------
    // STEP 10 : Save PDF
    // ------------------------------------------------------------

    const fileName = `SLIP_${payment.id}_${Date.now()}.pdf`;

    const slipPath =
      await this.persistPdf(
        fileName,
        pdfBuffer,
      );

    // ------------------------------------------------------------
    // STEP 11 : Update Payment
    // ------------------------------------------------------------

    await this.apPaymentRepository.updateSlip(
      payment.id,
      slipPath,
    );

    await this.apPaymentRepository.updateStatus(
      payment.id,
      'BANK_SLIP_CREATED',
    );

    // ------------------------------------------------------------
    // STEP 12 : Audit
    // ------------------------------------------------------------

    await this.apAuditRepository.logAction(
      payment.id,
      'BANK_SLIP_GENERATED',
      currentUser?.id ?? 0,
      payment.payment_status ?? undefined,
      'BANK_SLIP_CREATED',
    );

    this.logger.log(
      `Bank Slip Generated : ${payment.id}`,
    );

    return {
      paymentId: payment.id,
      slipPath,
      templateUid:
        templateRecord.template_uid,
      bankCode:
        templateRecord.template_uid,
      generatedAt: new Date(),
    };
  }

  async getSlipBuffer(
    paymentId: number,
  ): Promise<Buffer> {
    const payment =
      await this.apPaymentRepository.findById(
        paymentId,
      );

    if (!payment) {
      throw new NotFoundException(
        'Payment not found',
      );
    }

    if (!payment.slip_path) {
      throw new NotFoundException(
        'Bank Slip not generated',
      );
    }

    return fs.readFile(payment.slip_path);
  }

  // ----------------------------------------------------------------

  private buildSlipData(
    payment: any,
    waiting: any,
    supplier: any,
    companyBank: any,
    bank: any,
  ): SlipData {
    return {
      beneficiary_name:
        supplier?.supplier_name ?? '',

      beneficiary_address:
        supplier?.supplier_address ?? '',

      beneficiary_bank:
        bank?.bank_name ?? '',

      swift_bic:
        supplier?.swift_code ?? '',

      account_iban:
        supplier?.account_number ?? '',

      amount_figures:
        Number(
          payment.amount_need_to_pay,
        ).toFixed(2),

      amount_letters: '',

      currency:
        payment.currency ?? '',

      sender_name:
        companyBank?.company_name ?? '',

      sender_address:
        companyBank?.company_address ?? '',

      sender_account:
        companyBank?.account_number ?? '',

      motif:
        payment.remark ??
        waiting.invoice_number,

      date: new Date(
        payment.created_at,
      ).toLocaleDateString('en-GB'),

      license_no:
        waiting.license_number ?? '',

      bif_account:
        companyBank?.bif_account ?? '',
    };
  }

  private async persistPdf(
    fileName: string,
    buffer: Buffer,
  ): Promise<string> {
    await fs.mkdir(
      this.slipStorageDir,
      {
        recursive: true,
      },
    );

    const fullPath = path.join(
      this.slipStorageDir,
      fileName,
    );

    await fs.writeFile(
      fullPath,
      buffer,
    );

    return fullPath;
  }
}