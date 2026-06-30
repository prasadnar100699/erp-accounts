// src/modules/accounting/ar/services/debtor-balance.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { ARDebtorAccountRepository } from '../repositories/ar-debtor-account.repository';
import { QueryRunner } from 'typeorm';

@Injectable()
export class DebtorBalanceService {
  constructor(private readonly debtorAccountRepo: ARDebtorAccountRepository) {}

  async updateBalances(
    customerId: string, 
    changes: { creditDelta?: number; outstandingDelta?: number; unallocatedDelta?: number }, 
    queryRunner?: QueryRunner
  ): Promise<void> {
    const debtor = await this.debtorAccountRepo.findByClient(Number(customerId), queryRunner);
    if (!debtor) {
      throw new NotFoundException(`Debtor Account record for Customer ID ${customerId} not found.`);
    }

    if (changes.creditDelta) debtor.total_credit = Number(debtor.total_credit) + changes.creditDelta;
    if (changes.outstandingDelta) debtor.outstanding_amount = Number(debtor.outstanding_amount) + changes.outstandingDelta;
    if (changes.unallocatedDelta) debtor.unallocated_amount = Number(debtor.unallocated_amount) + changes.unallocatedDelta;

    // Save using repository manager
    const manager = (queryRunner ? queryRunner.manager : undefined) as any;
    if (manager) {
      await manager.save(debtor);
    } else {
      await (this.debtorAccountRepo as any).repository.save(debtor);
    }
  }
}