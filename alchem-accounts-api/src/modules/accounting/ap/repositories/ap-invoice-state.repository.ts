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

  async markClosed(
    sourceInvoiceId: number,
    paymentDate: Date,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(
      {
        source_invoice_id: sourceInvoiceId,
      },
      {
        status: 'PAID',
        is_closed: 'Y',
        outstanding_amount: 0,
        payment_date: paymentDate,
        updated_at: new Date(),
      },
    );
  }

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