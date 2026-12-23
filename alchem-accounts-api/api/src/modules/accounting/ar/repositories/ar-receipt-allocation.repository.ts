import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARReceiptAllocation } from '../../entities/ar-receipt-allocation.entity';

@Injectable()
export class ARReceiptAllocationRepository {
  private readonly logger = new Logger(ARReceiptAllocationRepository.name);

  constructor(
    @InjectRepository(ARReceiptAllocation)
    private readonly repository: Repository<ARReceiptAllocation>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async createAllocation(data: Partial<ARReceiptAllocation>, qr?: QueryRunner): Promise<ARReceiptAllocation> {
    const manager = this.getManager(qr);
    const entity = manager.create(ARReceiptAllocation, data);
    return manager.save(entity);
  }

  async findByReceipt(receiptId: number, qr?: QueryRunner): Promise<ARReceiptAllocation[]> {
    return this.getManager(qr).find(ARReceiptAllocation, { where: { receipt_id: receiptId } });
  }

  async findByInvoice(invoiceStateId: number, qr?: QueryRunner): Promise<ARReceiptAllocation[]> {
    return this.getManager(qr).find(ARReceiptAllocation, { where: { invoice_state_id: invoiceStateId } });
  }
}