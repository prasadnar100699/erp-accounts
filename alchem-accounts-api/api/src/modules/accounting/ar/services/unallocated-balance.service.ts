// src/modules/accounting/ar/services/unallocated-balance.service.ts
import { Injectable } from '@nestjs/common';
import { ARUnallocatedBalanceRepository } from '../repositories/ar-unallocated-balance.repository';
import { BalanceType } from '../../entities/ar-unallocated-balance.entity';
import { QueryRunner } from 'typeorm';

@Injectable()
export class UnallocatedBalanceService {
  constructor(private readonly unallocatedRepo: ARUnallocatedBalanceRepository) {}

  async trackUnallocated(
    receiptId: string, 
    customerId: string, 
    amount: number, 
    type: BalanceType, 
    queryRunner?: QueryRunner
  ): Promise<void> {
    let record = await this.unallocatedRepo.findByReceiptId(Number(receiptId), queryRunner);

    if (!record) {
      record = await this.unallocatedRepo.create({
        source_receipt_id: Number(receiptId),
        client_id: Number(customerId),
        amount: 0,
        balance_type: type,
      }, queryRunner);
    }

    record.amount = Number(record.amount) + amount;

    // Persist changes or remove if zero/negative
    if (record.amount <= 0) {
      await (this.unallocatedRepo as any).repository.remove(record);
    } else {
      await (this.unallocatedRepo as any).repository.save(record);
    }
  }
}