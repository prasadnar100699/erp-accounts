// src/modules/accounting/ap/services/bank-slip.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { BankSlipGeneratorService } from '../../bank-slip/services/bank-slip-generator.service';

@Injectable()
export class BankSlipService {
  private readonly logger = new Logger(BankSlipService.name);

  constructor(private readonly generator: BankSlipGeneratorService) {}

  async generateSlip(paymentId: number, currentUser: any) {
    this.logger.log(`[GENERATE SLIP] payment=${paymentId}`);
    return this.generator.generateSlip(paymentId, currentUser);
  }

  async regenerateSlip(paymentId: number, currentUser: any) {
    this.logger.log(`[REGENERATE SLIP] payment=${paymentId}`);
    return this.generator.regenerateSlip(paymentId, currentUser);
  }

  async downloadSlip(paymentId: number) {
    this.logger.log(`[DOWNLOAD SLIP] payment=${paymentId}`);
    return this.generator.getSlipBuffer(paymentId);
  }

  async getSlipInfo(paymentId: number) {
    return this.generator.getSlipInfo(paymentId);
  }
}