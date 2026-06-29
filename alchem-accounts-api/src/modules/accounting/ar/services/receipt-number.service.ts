// src/modules/accounting/ar/services/receipt-number.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ARReceipt } from '../../entities/ar-receipt.entity';

@Injectable()
export class ReceiptNumberService {
  private readonly logger = new Logger(ReceiptNumberService.name);

  constructor(
    @InjectRepository(ARReceipt)
    private readonly receiptRepository: Repository<ARReceipt>,
  ) {}

  async generateReceiptNo(): Promise<string> {
    const year = new Date().getFullYear();

    const lastReceipt = await this.receiptRepository
      .createQueryBuilder('r')
      .select('r.receipt_no')
      .where('r.receipt_no LIKE :pattern', { pattern: `RCPT-${year}-%` })
      .orderBy('r.receipt_id', 'DESC')
      .getOne();

    let sequence = 1;

    if (lastReceipt?.receipt_no) {
      const match = lastReceipt.receipt_no.match(/RCPT-\d+-(\d+)/);
      if (match) {
        sequence = parseInt(match[1]) + 1;
      }
    }

    const paddedSeq = String(sequence).padStart(6, '0');
    const receiptNo = `RCPT-${year}-${paddedSeq}`;

    this.logger.log(`Generated new receipt number: ${receiptNo}`);
    return receiptNo;
  }
}