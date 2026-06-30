import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';

import { PaymentMode } from '../../entities/payment-mode.entity';

@Injectable()
export class PaymentModeRepository {
  constructor(
    @InjectRepository(PaymentMode)
    private readonly repository: Repository<PaymentMode>,
  ) {}

  async findActive(): Promise<PaymentMode[]> {
    return this.repository
      .createQueryBuilder('paymentMode')
      .leftJoinAndSelect(
        'paymentMode.ledgerAccount',
        'ledgerAccount',
      )
      .where('paymentMode.isActive = :active', {
        active: true,
      })
      .orderBy('paymentMode.name', 'ASC')
      .getMany();
  }
}