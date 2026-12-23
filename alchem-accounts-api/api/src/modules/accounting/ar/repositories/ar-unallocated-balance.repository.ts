import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARUnallocatedBalance } from '../../entities/ar-unallocated-balance.entity';

@Injectable()
export class ARUnallocatedBalanceRepository {
  private readonly logger = new Logger(ARUnallocatedBalanceRepository.name);

  constructor(
    @InjectRepository(ARUnallocatedBalance)
    private readonly repository: Repository<ARUnallocatedBalance>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async create(data: Partial<ARUnallocatedBalance>, qr?: QueryRunner): Promise<ARUnallocatedBalance> {
    const manager = this.getManager(qr);
    const entity = manager.create(ARUnallocatedBalance, data);
    return manager.save(entity);
  }

  async findByReceiptId(receiptId: number, qr?: QueryRunner): Promise<ARUnallocatedBalance | null> {
    return this.getManager(qr).findOne(ARUnallocatedBalance, {
      where: { source_receipt_id: receiptId },
    });
  }
  
}