// src/modules/accounting/ap/repositories/ap-payment.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { ApPayment } from '../../entities/ap-payment.entity';

@Injectable()
export class ApPaymentRepository {
  constructor(
    @InjectRepository(ApPayment)
    private readonly repository: Repository<ApPayment>,
  ) {}

  private getRepository(
    manager?: EntityManager,
  ): Repository<ApPayment> {
    return manager
      ? manager.getRepository(ApPayment)
      : this.repository;
  }

  /**
   * Create Payment
   */
  async createPayment(
    payload: Partial<ApPayment>,
    manager?: EntityManager,
  ): Promise<ApPayment> {
    const repo = this.getRepository(manager);

    const payment = repo.create(payload);

    return repo.save(payment);
  }

  /**
   * Update any fields
   */
  async updatePayment(
    id: number,
    payload: Partial<ApPayment>,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = this.getRepository(manager);

    await repo.update(id, payload);
  }

  /**
   * Find by primary key
   */
  async findById(
    id: number,
    manager?: EntityManager,
  ): Promise<ApPayment | null> {
    return this.getRepository(manager).findOne({
      where: { id },
    });
  }

  /**
   * Find by waiting invoice
   */
  async findByWaitingId(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<ApPayment | null> {
    return this.getRepository(manager).findOne({
      where: {
        source_payment_waiting_id: waitingId,
      },
    });
  }

  /**
   * Find by voucher number
   */
  async findByReceiptNo(
    receiptNo: string,
    manager?: EntityManager,
  ): Promise<ApPayment | null> {
    return this.getRepository(manager).findOne({
      where: {
        receipt_no: receiptNo,
      },
    });
  }

  /**
   * Update payment status
   */
  async updateStatus(
    paymentId: number,
    status: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      payment_status: status,
      updated_at: new Date(),
    });
  }

  /**
   * Update slip path only
   */
  async updateSlip(
    paymentId: number,
    slipPath: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      slip_path: slipPath,
      updated_at: new Date(),
    });
  }

  /**
   * Phase 3
   * Save slip + update status together
   */
  async markSlipGenerated(
    paymentId: number,
    slipPath: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      slip_path: slipPath,
      payment_status: 'BANK_SLIP_CREATED',
      updated_at: new Date(),
    });
  }

  /**
   * Mark payment as completed with the full completion payload.
   */
  async completePayment(
    paymentId: number,
    payload: Partial<ApPayment>,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      ...payload,
      updated_at: new Date(),
    });
  }

  /**
   * Confirm payment
   */
  async confirmPayment(
    paymentId: number,
    confirmedBy: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      confirmed_by: confirmedBy,
      confirmed_at: new Date(),
      payment_status: 'PAID',
      updated_at: new Date(),
    });
  }

  /**
   * Mark payment as paid
   */
  async markPaid(
    paymentId: number,
    confirmedBy: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      confirmed_by: confirmedBy,
      confirmed_at: new Date(),
      payment_status: 'PAID',
      updated_at: new Date(),
    });
  }

  /**
   * Duplicate check by waiting invoice
   */
  async existsForWaitingInvoice(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<boolean> {
    const count = await this.getRepository(manager).count({
      where: {
        source_payment_waiting_id: waitingId,
      },
    });

    return count > 0;
  }

  /**
   * Duplicate check by supplier + invoice
   */
  async existsForInvoice(
    supplierKey: number | null | undefined,
    invoiceNumber: string | null | undefined,
    manager?: EntityManager,
  ): Promise<boolean> {
    if (!supplierKey || !invoiceNumber) {
      return false;
    }

    const count = await this.getRepository(manager).count({
      where: {
        supplier_key: supplierKey,
        invoice_number: invoiceNumber,
      },
    });

    return count > 0;
  }

  /**
   * Delete payment
   */
  async deletePayment(
    paymentId: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).delete(paymentId);
  }

  /**
   * Used by the download endpoint's existence check before hitting the filesystem.
   */
  async getSlipPath(
    paymentId: number,
    manager?: EntityManager,
  ): Promise<string | null> {
    const payment = await this.getRepository(manager).findOne({
      where: { id: paymentId },
      select: { slip_path: true },
    });
    return payment?.slip_path ?? null;
  }
}