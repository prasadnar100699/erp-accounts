// src/modules/accounting/ap/repositories/ap-audit.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { ApPaymentAudit } from '../../entities/ap-payment-audit.entity';

@Injectable()
export class ApAuditRepository {
  constructor(
    @InjectRepository(ApPaymentAudit)
    private readonly repository: Repository<ApPaymentAudit>,
  ) {}

  private getRepository(
    manager?: EntityManager,
  ): Repository<ApPaymentAudit> {
    return manager
      ? manager.getRepository(ApPaymentAudit)
      : this.repository;
  }

  /**
   * Create audit record
   */
  async createAudit(
    payload: Partial<ApPaymentAudit>,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit> {
    const repo = this.getRepository(manager);

    const audit = repo.create({
      ...payload,
      performed_at:
        payload.performed_at ?? new Date(),
    });

    return repo.save(audit);
  }

  /**
   * Generic audit logger
   */
  async logAction(
    paymentId: number,
    action: string,
    performedBy: number,
    oldStatus?: string,
    newStatus?: string,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit> {
    return this.createAudit(
      {
        payment_id: paymentId,
        action,
        old_status: oldStatus,
        new_status: newStatus,
        performed_by: performedBy,
        performed_at: new Date(),
      },
      manager,
    );
  }

  /**
   * Voucher Created
   */
  async logVoucherCreated(
    paymentId: number,
    performedBy: number,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit> {
    return this.logAction(
      paymentId,
      'PAYMENT_CREATED',
      performedBy,
      'READY_FOR_PAYMENT',
      'PAYMENT_CREATED',
      manager,
    );
  }

  /**
   * Bank Slip Generated
   */
  async logSlipGenerated(
    paymentId: number,
    performedBy: number,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit> {
    return this.logAction(
      paymentId,
      'BANK_SLIP_GENERATED',
      performedBy,
      'PAYMENT_CREATED',
      'BANK_SLIP_CREATED',
      manager,
    );
  }

  /**
   * Payment Confirmed
   */
  async logPaymentConfirmed(
    paymentId: number,
    performedBy: number,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit> {
    return this.logAction(
      paymentId,
      'PAYMENT_CONFIRMED',
      performedBy,
      'BANK_SLIP_CREATED',
      'PAID',
      manager,
    );
  }

  /**
   * Custom Status Change
   */
  async logStatusChange(
    paymentId: number,
    performedBy: number,
    oldStatus: string,
    newStatus: string,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit> {
    return this.logAction(
      paymentId,
      'STATUS_CHANGED',
      performedBy,
      oldStatus,
      newStatus,
      manager,
    );
  }

  /**
   * Complete audit history
   */
  async getAuditHistory(
    paymentId: number,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit[]> {
    return this.getRepository(manager).find({
      where: {
        payment_id: paymentId,
      },
      order: {
        performed_at: 'ASC',
      },
    });
  }

  /**
   * Latest audit record
   */
  async getLatestAudit(
    paymentId: number,
    manager?: EntityManager,
  ): Promise<ApPaymentAudit | null> {
    return this.getRepository(manager).findOne({
      where: {
        payment_id: paymentId,
      },
      order: {
        performed_at: 'DESC',
      },
    });
  }

  /**
   * Delete all audit history for payment
   */
  async deleteAudit(
    paymentId: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).delete({
      payment_id: paymentId,
    });
  }
}