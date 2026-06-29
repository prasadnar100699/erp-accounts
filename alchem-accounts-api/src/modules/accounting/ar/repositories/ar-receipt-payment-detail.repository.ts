import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARReceiptPaymentDetail, ClearanceStatus } from '../../entities/ar-receipt-payment-detail.entity';

@Injectable()
export class ARReceiptPaymentDetailRepository {
  private readonly logger = new Logger(ARReceiptPaymentDetailRepository.name);

  constructor(
    @InjectRepository(ARReceiptPaymentDetail)
    private readonly repository: Repository<ARReceiptPaymentDetail>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async createPaymentDetail(data: Partial<ARReceiptPaymentDetail>, qr?: QueryRunner): Promise<ARReceiptPaymentDetail> {
    const manager = this.getManager(qr);
    const entity = manager.create(ARReceiptPaymentDetail, data);
    return manager.save(entity);
  }

  async findByReceipt(receiptId: number, qr?: QueryRunner): Promise<ARReceiptPaymentDetail | null> {
    return this.getManager(qr).findOne(ARReceiptPaymentDetail, { where: { receipt_id: receiptId } });
  }

  async updateClearance(receiptId: number, status: ClearanceStatus, remarks?: string, qr?: QueryRunner): Promise<void> {
    await this.getManager(qr).update(
      ARReceiptPaymentDetail,
      { receipt_id: receiptId },
      { clearance_status: status, clearance_remarks: remarks, clearance_date: new Date() },
    );
  }
}