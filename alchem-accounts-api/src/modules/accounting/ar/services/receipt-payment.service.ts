// src/modules/accounting/ar/services/receipt-payment.service.ts
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { QueryRunner } from 'typeorm';
import { ARReceiptPaymentDetailRepository } from '../repositories/ar-receipt-payment-detail.repository';
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ClearanceStatus } from '../../entities/ar-receipt-payment-detail.entity';

@Injectable()
export class ReceiptPaymentService {
  private readonly logger = new Logger(ReceiptPaymentService.name);

  constructor(
    private readonly paymentDetailRepo: ARReceiptPaymentDetailRepository,
  ) {}

  async createPaymentDetail(
    receiptId: number,
    dto: CreateReceiptDto,
    qr: QueryRunner,
  ): Promise<void> {
    const paymentData: any = {
      receipt_id: receiptId,
      payment_mode: dto.receipt_mode,
      bank_name: dto.bank_name,
      transaction_id: dto.bank_reference || dto.transaction_id,
      upi_id: dto.upi_id,
      cheque_number: dto.cheque_number,
      cheque_date: dto.cheque_date,
      dd_number: dto.dd_number,
      dd_issue_date: dto.dd_issue_date,
      clearance_status: ClearanceStatus.PENDING,
    };

    // Validation for non-cash modes
    if (dto.receipt_mode !== 'CASH') {
      if (!dto.bank_name && !dto.bank_id) {
        throw new BadRequestException('Bank details required for non-cash payment');
      }
    }

    await this.paymentDetailRepo.createPaymentDetail(paymentData, qr);
    this.logger.log(`Payment detail created for receipt ${receiptId}`);
  }
}