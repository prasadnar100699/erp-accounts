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

  /**
   * Called when bank slip is generated.
   * Only touches payment_status (+ updated_at).
   */
  async markBankSlipGenerated(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      { payment_waiting_id: waitingId },
      {
        payment_status: 'BANK_SLIP_CREATED',
        updated_at: new Date(),
      },
    );
  }

  async markPaidWithDetails(
    waitingId: number,
    payload: {
      paidAmount: number;
      bankReferenceNo?: string | null;
    },
    // manager parameter can stay for future use, but we will not pass it from completePayment
    manager?: EntityManager,
  ): Promise<void> {
    const now = new Date();

    // Always go through the inventory DataSource
    const ds = this.dataSource;   // injected with @InjectDataSource('inventory')

    try {
      await ds.query(
        `
        UPDATE payment_waiting_list
        SET
          payment_status          = ?,
          partial_paid_amount     = ?,
          bank_reference_no       = ?,
          swift_copy_updated_date = ?,
          updated_at              = ?
        WHERE payment_waiting_id  = ?
        `,
        [
          'PAID',
          payload.paidAmount,
          payload.bankReferenceNo ?? null,
          now,
          now,
          waitingId,
        ],
      );
    } catch (err: any) {
      if (err?.code === 'ER_BAD_FIELD_ERROR' || err?.errno === 1054) {
        console.warn(
          '[PaymentWaitingRepository] Extra columns missing – falling back',
          err.sqlMessage,
        );
        await ds.query(
          `
          UPDATE payment_waiting_list
          SET
            payment_status      = ?,
            partial_paid_amount = ?,
            updated_at          = ?
          WHERE payment_waiting_id = ?
          `,
          ['PAID', payload.paidAmount, now, waitingId],
        );
        return;
      }
      throw err;
    }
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