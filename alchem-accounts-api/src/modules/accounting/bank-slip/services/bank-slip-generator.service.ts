import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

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

  constructor(
    private readonly factory: BankSlipFactory,
    private readonly pdfService: PdfService,
    private readonly templateRepo: BankSlipTemplateRepository,
    private readonly apPaymentRepository: ApPaymentRepository,
    private readonly apAuditRepository: ApAuditRepository,
    private readonly purchaseRepository: PurchaseRepository,
    private readonly paymentWaitingRepository: PaymentWaitingRepository,
  ) {}

  private async resolveTemplate(bankId: number) {
    const direct = await this.templateRepo.findAssignedTemplate(bankId);
    if (direct) {
      return direct;
    }

    for (const bankDetailsKey of
      await this.purchaseRepository.getBeneficiaryDetailsKeysByBankKey(bankId)) {
      const template = await this.templateRepo.findAssignedTemplate(bankDetailsKey);
      if (template) {
        return template;
      }
    }

    return null;
  }

  /** Builds the PDF from live data without writing it to disk. */
  private async buildSlip(payment: any) {
    if (payment.source_payment_waiting_id == null) {
      throw new BadRequestException('Payment has no source payment waiting id.');
    }

    const waiting = await this.purchaseRepository.getPaymentWaiting(
      payment.source_payment_waiting_id,
    );
    if (!waiting) {
      throw new NotFoundException('Payment Waiting record not found');
    }

    const supplier = await this.purchaseRepository.getSupplier(waiting.supplier_key);
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    if (!payment.bank_id) {
      throw new BadRequestException('Payment has no assigned bank.');
    }

    const companyBank = await this.purchaseRepository.getCompanyBank(payment.bank_id, payment.company_key);
    if (!companyBank) {
      throw new NotFoundException('Company Bank not found');
    }

    const bank = await this.purchaseRepository.getBankMaster(companyBank.bank_key);
    if (!bank) {
      throw new NotFoundException('Bank Master not found');
    }

    const templateRecord = await this.resolveTemplate(payment.bank_id);
    if (!templateRecord) {
      throw new BadRequestException(
        `No Bank Slip Template assigned for bank ${payment.bank_id}.`,
      );
    }

    const template = this.factory.getTemplate(templateRecord.template_uid);
    const slipData = this.buildSlipData(payment, waiting, supplier, companyBank, bank);

    try {
      const pdf = await this.pdfService.renderSlip(template, slipData);
      return { pdf, templateRecord, bank };
    } catch (error) {
      this.logger.error(`PDF render failed for payment ${payment.id}`, error);
      throw new InternalServerErrorException('Unable to generate PDF');
    }
  }

  async generateSlip(paymentId: number, currentUser: any): Promise<GenerateSlipResultDto> {
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    const { templateRecord, bank } = await this.buildSlip(payment);

    if (payment.payment_status === 'PAYMENT_CREATED') {
      const sourceWaitingId = payment.source_payment_waiting_id;
      if (sourceWaitingId == null) {
        throw new BadRequestException('Payment has no source payment waiting id.');
      }

      await this.apPaymentRepository.updateStatus(payment.id, 'BANK_SLIP_CREATED');
      await this.paymentWaitingRepository.markBankSlipGenerated(
        sourceWaitingId,
      );
      await this.apAuditRepository.logAction(
        payment.id,
        'BANK_SLIP_GENERATED',
        Number(
          currentUser?.id ??
            currentUser?.userId ??
            currentUser?.user_id ??
            currentUser?.user_key ??
            currentUser?.userKey ??
            currentUser?.sub ??
            0,
        ),
        payment.payment_status ?? undefined,
        'BANK_SLIP_CREATED',
        {
          invoice_currency: payment.currency ?? null,
          foreign_amount: payment.amount_need_to_pay ?? null,
          fx_rate: payment.payment_fx_rate ?? null,
          local_currency: payment.local_currency ?? null,
          local_amount: payment.local_amount ?? null,
        },
      );
    }

    return {
      paymentId: payment.id,
      slipPath: '',
      templateUid: templateRecord.template_uid,
      bankCode: bank.bank_code ?? bank.bank_name ?? null,
      generatedAt: new Date(),
    };
  }

  async regenerateSlip(paymentId: number, currentUser: any): Promise<GenerateSlipResultDto> {
    return this.generateSlip(paymentId, currentUser);
  }

  async getSlipInfo(paymentId: number) {
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return {
      paymentId: payment.id,
      hasSlip: true,
      paymentStatus: payment.payment_status,
      slipUrl: `/api/v1/ap/payments/${payment.id}/slip`,
    };
  }

  async getSlipBuffer(paymentId: number): Promise<Buffer> {
    const payment = await this.apPaymentRepository.findById(paymentId);
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return (await this.buildSlip(payment)).pdf;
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

}