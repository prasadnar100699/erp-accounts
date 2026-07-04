// src/modules/accounting/ap/repositories/payment-waiting.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { PaymentWaitingList } from '../../integration/entities/payment-waiting-list.entity';

@Injectable()
export class PaymentWaitingRepository {
  constructor(
    @InjectDataSource('inventory')
    private readonly dataSource: DataSource,
  ) {}

  private getRepository(manager?: EntityManager): Repository<PaymentWaitingList> {
    return manager
      ? manager.getRepository(PaymentWaitingList)
      : this.dataSource.getRepository(PaymentWaitingList);
  }

  async findById(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<PaymentWaitingList | null> {
    return this.getRepository(manager).findOne({
      where: {
        payment_waiting_id: waitingId,
      },
    });
  }

  async findByInvoiceNumber(
    invoiceNumber: string,
    supplierKey: number,
    manager?: EntityManager,
  ): Promise<PaymentWaitingList | null> {
    return this.getRepository(manager).findOne({
      where: {
        invoice_number: invoiceNumber,
        supplier_key: supplierKey,
      },
    });
  }

  async updatePaymentStatus(
    waitingId: number,
    paymentStatus: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        payment_waiting_id: waitingId,
      },
      {
        payment_status: paymentStatus,
        updated_at: new Date(),
      },
    );
  }

  async updateBank(
    waitingId: number,
    bankKey: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        payment_waiting_id: waitingId,
      },
      {
        bank_key: bankKey,
        updated_at: new Date(),
      },
    );
  }

  async markPaymentCreated(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        payment_waiting_id: waitingId,
      },
      {
        payment_status: 'PAYMENT_CREATED',
        updated_at: new Date(),
      },
    );
  }

  async markBankSlipGenerated(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        payment_waiting_id: waitingId,
      },
      {
        payment_status: 'BANK_SLIP_CREATED',
        updated_at: new Date(),
      },
    );
  }

  async markPaid(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<void> {
    const targetRepository = manager?.getRepository(PaymentWaitingList) ?? this.dataSource.getRepository(PaymentWaitingList);

    if (manager) {
      await manager.query(
        `UPDATE payment_waiting_list SET payment_status = ?, updated_at = ? WHERE payment_waiting_id = ?`,
        ['PAID', new Date(), waitingId],
      );
      return;
    }

    await this.dataSource.query(
      `UPDATE payment_waiting_list SET payment_status = ?, updated_at = ? WHERE payment_waiting_id = ?`,
      ['PAID', new Date(), waitingId],
    );
  }

  async updateStatus(
    waitingId: number,
    status: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        payment_waiting_id: waitingId,
      },
      {
        status,
        updated_at: new Date(),
      },
    );
  }

  async exists(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<boolean> {
    const count = await this.getRepository(manager).count({
      where: {
        payment_waiting_id: waitingId,
      },
    });

    return count > 0;
  }
}