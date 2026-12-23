// src/modules/accounting/ap/repositories/ap-invoice-state.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { ApInvoiceState } from '../../entities/ap-invoice-state.entity';

@Injectable()
export class ApInvoiceStateRepository {
  constructor(
    @InjectRepository(ApInvoiceState)
    private readonly repository: Repository<ApInvoiceState>,
  ) {}

  private getRepository(manager?: EntityManager): Repository<ApInvoiceState> {
    return manager
      ? manager.getRepository(ApInvoiceState)
      : this.repository;
  }

  async findBySourceInvoiceId(
    sourceInvoiceId: number,
    manager?: EntityManager,
  ): Promise<ApInvoiceState | null> {
    return this.getRepository(manager).findOne({
      where: {
        source_invoice_id: sourceInvoiceId,
      },
    });
  }

  async createState(
    payload: Partial<ApInvoiceState>,
    manager?: EntityManager,
  ): Promise<ApInvoiceState> {
    const repo = this.getRepository(manager);
    const entity = repo.create(payload);
    return repo.save(entity);
  }

  async updateState(
    id: number,
    payload: Partial<ApInvoiceState>,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(id, payload);
  }

  async updatePaymentStatus(
    sourceInvoiceId: number,
    status: string,
    paymentDate?: Date,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        source_invoice_id: sourceInvoiceId,
      },
      {
        status,
        payment_date: paymentDate,
        updated_at: new Date(),
      },
    );
  }

  async updateOutstanding(
    sourceInvoiceId: number,
    outstandingAmount: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        source_invoice_id: sourceInvoiceId,
      },
      {
        outstanding_amount: outstandingAmount,
        updated_at: new Date(),
      },
    );
  }

  /**
   * Called when supplier payment is completed (PAID).
   * Sets payment_fx_rate (NOT invoice_fx_rate), payment_date, clears outstanding,
   * marks closed and status = PAID.
   */
  async markClosed(
    sourceInvoiceId: number,
    closedAt: Date,
    paymentFxRate: number | null | undefined,
    manager: EntityManager,
  ): Promise<void> {
    const patch: Partial<ApInvoiceState> = {
      is_closed: 'Y',
      status: 'PAID',
      outstanding_amount: 0,
      payment_date: closedAt,
      updated_at: new Date(),
    };

    // Only set when we have a real number — never pass null
    if (paymentFxRate != null && Number(paymentFxRate) > 0) {
      patch.payment_fx_rate = Number(paymentFxRate);
    }

    await manager.update(
      ApInvoiceState,
      { source_invoice_id: sourceInvoiceId },
      patch,
    );
  }

  /**
   * Set / update payment FX rate only (e.g. at voucher create time).
   */
  async updateFxRate(
    sourceInvoiceId: number,
    paymentFxRate: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        source_invoice_id: sourceInvoiceId,
      },
      {
        payment_fx_rate: paymentFxRate,
        updated_at: new Date(),
      },
    );
  }

  /**
   * Apply payment-side FX + status when voucher is created (not yet PAID).
   * Keeps outstanding until completePayment; locks payment_fx_rate + payment_date.
   */
  async applyPaymentCreated(
    sourceInvoiceId: number,
    data: {
      payment_fx_rate: number;
      payment_date: Date;
      currency_code: string;
      outstanding_amount?: number;
      status?: string;
    },
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      { source_invoice_id: sourceInvoiceId },
      {
        payment_fx_rate: data.payment_fx_rate,
        payment_date: data.payment_date,
        currency_code: data.currency_code,
        outstanding_amount: data.outstanding_amount,
        status: data.status ?? 'PAYMENT_CREATED',
        updated_at: new Date(),
      },
    );
  }

  async exists(
    sourceInvoiceId: number,
    manager?: EntityManager,
  ): Promise<boolean> {
    const count = await this.getRepository(manager).count({
      where: {
        source_invoice_id: sourceInvoiceId,
      },
    });

    return count > 0;
  }
}
