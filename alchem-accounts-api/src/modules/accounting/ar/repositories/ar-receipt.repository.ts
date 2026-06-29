import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARReceipt, ReceiptStatus } from '../../entities/ar-receipt.entity';

@Injectable()
export class ARReceiptRepository {
  private readonly logger = new Logger(ARReceiptRepository.name);

  constructor(
    @InjectRepository(ARReceipt)
    private readonly repository: Repository<ARReceipt>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async createReceipt(data: Partial<ARReceipt>, qr?: QueryRunner): Promise<ARReceipt> {
    const manager = this.getManager(qr);
    const receipt = manager.create(ARReceipt, data);
    return manager.save(receipt);
  }

  async findById(receiptId: number, qr?: QueryRunner): Promise<ARReceipt | null> {
   return this.getManager(qr).findOne(ARReceipt, {
      where: { receipt_id: receiptId },
      relations: { allocations: true, paymentDetail: true }, // New syntax for TypeORM v0.3+
    });
  }

  async findByReceiptNo(receiptNo: string, qr?: QueryRunner): Promise<ARReceipt | null> {
    return this.getManager(qr).findOne(ARReceipt, { where: { receipt_no: receiptNo } });
  }

  async exists(receiptId: number, qr?: QueryRunner): Promise<boolean> {
    const count = await this.getManager(qr).count(ARReceipt, { where: { receipt_id: receiptId } });
    return count > 0;
  }

  async updateStatus(receiptId: number, status: ReceiptStatus, qr?: QueryRunner): Promise<void> {
    await this.getManager(qr).update(ARReceipt, { receipt_id: receiptId }, { receipt_status: status });
  }

  async confirmReceipt(receiptId: number, confirmedBy: string, confirmedById?: number, qr?: QueryRunner): Promise<void> {
    await this.getManager(qr).update(
      ARReceipt,
      { receipt_id: receiptId },
      {
        receipt_status: ReceiptStatus.RECEIPT_CONFIRMED,
        confirmed_by: confirmedBy,
        confirmed_by_id: confirmedById,
        confirmed_at: new Date(),
        snapshot_locked: true,
      },
    );
  }

  async listReceipts(filters: any = {}, qr?: QueryRunner) {
    const qb = this.getManager(qr).createQueryBuilder(ARReceipt, 'r');
    return qb.getManyAndCount();
  }
}